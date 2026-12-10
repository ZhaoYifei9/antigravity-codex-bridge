import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { approvalThreadId, compactThread, compactTurnItem, summarizeItem } from "./codex-client.mjs";
import { buildUserInput } from "./validators.mjs";
import { createGitWorktree } from "./worktrees.mjs";

export const APP_UI_URI = "ui://codex-bridge/app.html";

const execFileAsync = promisify(execFile);
const APPROVAL_DECISIONS = ["accept", "acceptForSession", "decline", "cancel"];
const LEGACY_DECISIONS = {
  accept: "approved",
  acceptForSession: "approved_for_session",
  decline: { denied: { rejection: "Declined by user" } },
  cancel: "abort",
};
const STANDARD_REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
const ALL_THREAD_SOURCE_KINDS = [
  "cli",
  "vscode",
  "exec",
  "appServer",
  "subAgent",
  "subAgentReview",
  "subAgentCompact",
  "subAgentThreadSpawn",
  "subAgentOther",
  "unknown",
];

const APP_ONLY_META = {
  ui: { visibility: ["app"] },
};

const CONTROL_CENTER_META = {
  ui: { resourceUri: APP_UI_URI },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "Codex Bridge" },
      { type: "global", title: "Codex Bridge" },
    ],
  },
};

export const TOOLS = [
  {
    name: "codex_control_center",
    title: "Codex Bridge Control Center",
    description:
      "Open the interactive Codex Bridge Control Center UI (shared daemon threads, pending approval queue, ~/.codex/config.toml model/effort settings, and live account quota bars).",
    _meta: CONTROL_CENTER_META,
    inputSchema: {
      type: "object",
      properties: {
        tab: {
          type: "string",
          enum: ["threads", "approvals", "settings"],
          description: "Optional initial tab to open.",
        },
      },
    },
  },
  {
    name: "codex_status",
    description:
      "Check connection to the Codex App-Server (auto-starting the local shared daemon if needed), daemon version, account auth status, rate limits, and pending approval requests.",
    inputSchema: {
      type: "object",
      properties: {
        autoStart: {
          type: "boolean",
          description: "Auto-start the local shared Codex daemon if not running (default true).",
        },
        includeRateLimits: {
          type: "boolean",
          description: "Also query account/rateLimits/read (default true).",
        },
      },
    },
  },
  {
    name: "codex_list_models",
    description: "List available Codex models and supported reasoning efforts.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Optional max models to return." },
        includeHidden: { type: "boolean", description: "Include hidden models." },
      },
    },
  },
  {
    name: "codex_list_threads",
    description:
      "List Codex threads from the shared local daemon (including parent/fork ancestry). Set loadedOnly=true to list only threads currently loaded in daemon memory.",
    inputSchema: {
      type: "object",
      properties: {
        loadedOnly: {
          type: "boolean",
          description: "If true, calls thread/loaded/list instead of thread/list.",
        },
        cwd: {
          type: "string",
          description: "Optional exact working directory filter.",
        },
        searchTerm: {
          type: "string",
          description: "Optional substring filter on thread title.",
        },
        parentThreadId: {
          type: "string",
          description: "Optional filter to return only direct child threads of this parentThreadId.",
        },
        archived: {
          type: "boolean",
          description: "True for archived threads only; false/omitted for active threads.",
        },
        allProviders: {
          type: "boolean",
          description: "Include threads across all model providers (default true; passes modelProviders=[]).",
        },
        includeSubagents: {
          type: "boolean",
          description: "Include subagent and non-interactive threads in addition to interactive sessions (default false).",
        },
        limit: { type: "number", description: "Page size (default 20)." },
        cursor: { type: "string", description: "Pagination cursor from a previous call." },
      },
    },
  },
  {
    name: "codex_read_thread",
    description:
      "Read a Codex thread's metadata, turns, or items without resuming or altering thread state.",
    inputSchema: {
      type: "object",
      required: ["threadId"],
      properties: {
        threadId: { type: "string", description: "Codex thread ID." },
        mode: {
          type: "string",
          enum: ["summary", "metadata", "turns", "items"],
          description:
            "'summary' reads metadata + last N turns via thread/read (default); 'metadata' skips turns; 'turns' calls paginated thread/turns/list; 'items' calls paginated thread/items/list.",
        },
        lastTurns: {
          type: "number",
          description: "For mode='summary', max recent turns to return (default 5).",
        },
        turnId: {
          type: "string",
          description: "For mode='items', optional turnId filter.",
        },
        limit: { type: "number", description: "Page size for 'turns' or 'items' mode." },
        cursor: { type: "string", description: "Pagination cursor for 'turns' or 'items' mode." },
      },
    },
  },
  {
    name: "codex_open_project",
    description: "Open an existing local directory in Codex Desktop without creating a thread.",
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: { path: { type: "string", description: "Local project directory to open." } },
    },
  },
  {
    name: "codex_start_thread",
    description:
      "Create a new Codex thread on the shared local app-server daemon (visible to Codex CLI and Desktop).",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Absolute working directory for the thread." },
        model: { type: "string", description: "Optional model ID override." },
        sandbox: {
          type: "string",
          enum: ["read-only", "workspace-write", "danger-full-access"],
          description: "Sandbox mode for this thread.",
        },
        approvalPolicy: {
          type: "string",
          enum: ["untrusted", "on-request", "never"],
          description: "Approval policy for commands and file edits.",
        },
        openInDesktop: { type: "boolean", description: "Open the thread directory in Codex Desktop after creation." },
        name: { type: "string", description: "Optional human-readable title." },
        developerInstructions: {
          type: "string",
          description: "Optional developer instructions injected for this thread.",
        },
        ephemeral: {
          type: "boolean",
          description: "If true, do not persist rollout history to disk.",
        },
      },
    },
  },
  {
    name: "codex_create_worktree_thread",
    description:
      "Create an isolated, locked Git worktree at a given ref/branch and immediately start a Codex thread inside it (with optional initial prompt).",
    inputSchema: {
      type: "object",
      required: ["repoPath"],
      properties: {
        repoPath: { type: "string", description: "Path to an existing local Git repository." },
        ref: {
          type: "string",
          description: "Git ref/commit/branch to base the worktree on (default 'HEAD').",
        },
        newBranch: {
          type: "string",
          description: "Optional new branch name to create in the worktree (detached HEAD if omitted).",
        },
        worktreePath: {
          type: "string",
          description: "Optional explicit target path for the new worktree.",
        },
        openInDesktop: { type: "boolean", description: "Open the thread directory in Codex Desktop after creation." },
        name: { type: "string", description: "Optional thread title." },
        model: { type: "string", description: "Optional model override." },
        sandbox: {
          type: "string",
          enum: ["read-only", "workspace-write", "danger-full-access"],
        },
        approvalPolicy: {
          type: "string",
          enum: ["untrusted", "on-request", "never"],
        },
        prompt: {
          type: "string",
          description: "Optional initial prompt to start immediately in the new worktree thread.",
        },
        wait: {
          type: "boolean",
          description: "When prompt is provided, wait for completion/approval (default true).",
        },
        timeoutSec: { type: "number", description: "Max wait seconds (default 120; keep <= 120s to avoid host MCP timeouts)." },
        verbose: {
          type: "boolean",
          description: "Include full raw items, diff (up to 14KB), and recentEvents instead of the default compact summary (default false).",
        },
      },
    },
  },
  {
    name: "codex_resume_thread",
    description:
      "Attach to / resume an existing Codex thread on the shared daemon so this connector receives its live events and can send turns to it.",
    inputSchema: {
      type: "object",
      required: ["threadId"],
      properties: {
        threadId: { type: "string", description: "Existing thread ID." },
        cwd: { type: "string", description: "Optional cwd override." },
        model: { type: "string", description: "Optional model override." },
        sandbox: {
          type: "string",
          enum: ["read-only", "workspace-write", "danger-full-access"],
        },
        approvalPolicy: {
          type: "string",
          enum: ["untrusted", "on-request", "never"],
        },
      },
    },
  },
  {
    name: "codex_send_turn",
    description:
      "Send a prompt (turn/start) to a Codex thread (auto-resuming if not yet attached). Supports multimodal localImages, JSON Schema outputSchema, reasoning effort, and synchronous wait or async background execution.",
    inputSchema: {
      type: "object",
      required: ["threadId", "prompt"],
      properties: {
        threadId: { type: "string", description: "Target thread ID." },
        prompt: { type: "string", description: "Instruction text to send to Codex." },
        localImages: {
          type: "array",
          items: { type: "string" },
          description: "Optional local image paths (up to 10 images, <= 20 MiB each).",
        },
        outputSchema: {
          type: "object",
          description: "Optional JSON Schema constraining the final assistant response.",
        },
        cwd: { type: "string", description: "Optional working directory override." },
        model: { type: "string", description: "Optional model override." },
        effort: {
          type: "string",
          description: "Optional reasoning effort (e.g. low, medium, high, xhigh).",
        },
        approvalPolicy: {
          type: "string",
          enum: ["untrusted", "on-request", "never"],
        },
        wait: {
          type: "boolean",
          description: "Wait for turn completion or approval request (default true).",
        },
        timeoutSec: {
          type: "number",
          description: "Max wait seconds when wait=true (default 120, max 600; keep <= 120s for most MCP hosts and poll for longer runs).",
        },
        verbose: {
          type: "boolean",
          description: "Include full raw items, diff (up to 14KB), and recentEvents instead of the default compact summary (default false). Full telemetry is archived to telemetryLogPath when CODEX_BRIDGE_DATA_DIR is set.",
        },
      },
    },
  },
  {
    name: "codex_poll_thread",
    description:
      "Inspect live status, accumulated assistant output, compact item summary, diff preview, context window usage, pending approvals, and telemetryLogPath for a thread. Optionally wait up to waitSec seconds for completion or approval.",
    inputSchema: {
      type: "object",
      required: ["threadId"],
      properties: {
        threadId: { type: "string", description: "Thread ID to poll." },
        turnId: { type: "string", description: "Optional specific turn ID." },
        waitSec: {
          type: "number",
          description: "Optional seconds to wait for turn completion or approval (default 0, max 300; keep <= 120s for most MCP hosts).",
        },
        verbose: {
          type: "boolean",
          description: "Include full raw items, diff (up to 14KB), and recentEvents instead of the default compact summary (default false).",
        },
      },
    },
  },
  {
    name: "codex_steer_turn",
    description:
      "Steer/redirect an actively running Codex turn (turn/steer) with new instructions and optional localImages without cancelling it.",
    inputSchema: {
      type: "object",
      required: ["threadId", "prompt"],
      properties: {
        threadId: { type: "string", description: "Thread ID with an active turn." },
        prompt: { type: "string", description: "Steering instruction to inject." },
        localImages: {
          type: "array",
          items: { type: "string" },
          description: "Optional local image paths to attach while steering.",
        },
        expectedTurnId: {
          type: "string",
          description: "Active turn ID (auto-detected if omitted).",
        },
      },
    },
  },
  {
    name: "codex_interrupt_turn",
    description: "Interrupt/cancel an actively running Codex turn (turn/interrupt).",
    inputSchema: {
      type: "object",
      required: ["threadId"],
      properties: {
        threadId: { type: "string", description: "Thread ID with an active turn." },
        turnId: { type: "string", description: "Active turn ID (auto-detected if omitted)." },
      },
    },
  },
  {
    name: "codex_review",
    description:
      "Run a structured Codex code review (review/start) against uncommittedChanges, baseBranch, a commit SHA, or custom instructions.",
    inputSchema: {
      type: "object",
      required: ["threadId", "targetType"],
      properties: {
        threadId: { type: "string", description: "Thread ID to run the review on." },
        targetType: {
          type: "string",
          enum: ["uncommittedChanges", "baseBranch", "commit", "custom"],
        },
        branch: { type: "string", description: "Required for targetType='baseBranch'." },
        sha: { type: "string", description: "Required for targetType='commit'." },
        title: { type: "string", description: "Optional commit title for targetType='commit'." },
        instructions: { type: "string", description: "Required for targetType='custom'." },
        wait: { type: "boolean", description: "Wait for review completion (default true)." },
        timeoutSec: { type: "number", description: "Max wait seconds (default 120)." },
        verbose: {
          type: "boolean",
          description: "Include full raw items, diff (up to 14KB), and recentEvents instead of the default compact summary (default false).",
        },
      },
    },
  },
  {
    name: "codex_manage_thread",
    description:
      "Manage Codex thread lifecycle: fork, compact context in-place, rename, archive, unarchive, revert history before a turn, or delete.",
    inputSchema: {
      type: "object",
      required: ["action", "threadId"],
      properties: {
        action: {
          type: "string",
          enum: ["fork", "compact", "rename", "archive", "unarchive", "revert", "delete"],
        },
        threadId: { type: "string", description: "Target thread ID." },
        name: { type: "string", description: "Required for action='rename'; optional title for 'fork'." },
        lastTurnId: {
          type: "string",
          description: "Optional inclusive last turn ID for action='fork'.",
        },
        beforeTurnId: {
          type: "string",
          description: "Required for action='revert': drop this turn and all later turns from history.",
        },
        cwd: { type: "string", description: "Optional cwd override for action='fork'." },
        model: { type: "string", description: "Optional model override for action='fork'." },
      },
    },
  },
  {
    name: "codex_respond_approval",
    description:
      "List pending Codex approval / user-input requests, or respond to a specific pending requestId.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["list", "respond"] },
        threadId: { type: "string", description: "Optional thread filter for action='list'." },
        requestId: {
          type: ["string", "number"],
          description: "Required when action='respond'.",
        },
        epoch: { type: "integer", description: "Connection epoch from the listed request. Required when a request ID is reused after reconnecting." },
        decision: {
          type: "string",
          enum: APPROVAL_DECISIONS,
          description: "Decision for command execution or file change approval requests.",
        },
        answers: {
          type: "object",
          description: "For item/tool/requestUserInput: map of questionId to a string, string[], or { answers: string[] }.",
        },
        rawResult: {
          type: "object",
          description: "Optional raw JSON result for experimental server requests (e.g. permissions).",
        },
        waitSec: {
          type: "number",
          description: "Optionally wait up to waitSec seconds after responding (default 0).",
        },
      },
    },
  },
  {
    name: "codex_rpc",
    description:
      "Raw escape hatch to call a Codex App-Server JSON-RPC method. Disabled unless CODEX_BRIDGE_ENABLE_RAW_RPC=1.",
    inputSchema: {
      type: "object",
      required: ["method"],
      properties: {
        method: { type: "string", description: "Codex app-server JSON-RPC method name." },
        params: { type: "object", description: "Optional JSON params object." },
        timeoutSec: { type: "number", description: "RPC timeout in seconds (default 30)." },
      },
    },
  },

  // --- App-only tools (hidden from model context, callable only by Control Center UI) ---
  {
    name: "codex_ui_overview",
    description: "App-only: fetch full Control Center snapshot (status, threads, approvals, models, config, quota).",
    _meta: APP_ONLY_META,
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number" },
        cursor: { type: "string" },
        archived: { type: "boolean" },
        allProviders: { type: "boolean" },
        includeSubagents: { type: "boolean" },
      },
    },
  },
  {
    name: "codex_ui_update_config",
    description: "App-only: update ~/.codex/config.toml model and reasoning effort via config/batchWrite.",
    _meta: APP_ONLY_META,
    inputSchema: {
      type: "object",
      properties: {
        model: { type: ["string", "null"] },
        reasoningEffort: { type: ["string", "null"] },
      },
    },
  },
  {
    name: "codex_ui_thread_action",
    description: "App-only: perform thread actions (read, readTurnItems, interrupt, archive, unarchive, compact, fork, rename, openDesktop).",
    _meta: APP_ONLY_META,
    inputSchema: {
      type: "object",
      required: ["action", "threadId"],
      properties: {
        action: {
          type: "string",
          enum: ["read", "readTurnItems", "interrupt", "archive", "unarchive", "compact", "fork", "rename", "openDesktop"],
        },
        threadId: { type: "string" },
        turnId: { type: "string" },
        cursor: { type: "string" },
        limit: { type: "number" },
        name: { type: "string" },
      },
    },
  },
  {
    name: "codex_ui_respond_approval",
    description: "App-only: approve, decline, or answer a pending server request from the Control Center UI.",
    _meta: APP_ONLY_META,
    inputSchema: {
      type: "object",
      required: ["requestId"],
      properties: {
        requestId: { type: ["string", "number"] },
        epoch: { type: "integer" },
        decision: { type: "string", enum: APPROVAL_DECISIONS },
        answers: { type: "object" },
        rawResult: { type: "object" },
      },
    },
  },
];

async function ensureThreadAttached(client, threadId) {
  if (client.threads.has(threadId)) return;
  try {
    await client.request("thread/resume", { threadId, excludeTurns: true });
    client._getThreadState(threadId);
  } catch (err) {
    process.stderr.write(`[codex-bridge] auto-resume note (${threadId}): ${err.message}\n`);
  }
}

async function safeRpc(client, method, params) {
  try {
    return { ok: true, data: await client.request(method, params) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function threadActivityPriority(thread) {
  const status = thread.status?.type ?? thread.status;
  if (status === "active" || status === "running" ||
      thread.liveStatus === "active" || thread.liveStatus === "running" || thread.activeTurnId) {
    return 2;
  }
  return thread.isLoaded ? 1 : 0;
}

function dedupeThreadsById(threads) {
  const byId = new Map();
  for (const thread of threads) {
    const entry = byId.get(thread.id);
    if (!entry) {
      byId.set(thread.id, { preferred: thread, merged: thread });
      continue;
    }

    // Compare the original winners so flags borrowed from older rollouts do not break ties.
    const current = entry.preferred;
    const currentTime = Number(current.updatedAt ?? current.createdAt ?? 0);
    const newTime = Number(thread.updatedAt ?? thread.createdAt ?? 0);
    if (newTime > currentTime ||
        (newTime === currentTime && threadActivityPriority(thread) > threadActivityPriority(current))) {
      entry.preferred = thread;
    }
    entry.merged = {
      ...entry.preferred,
      isLoaded: Boolean(entry.merged.isLoaded || thread.isLoaded),
      activeTurnId: entry.preferred.activeTurnId || entry.merged.activeTurnId || thread.activeTurnId || null,
    };
  }
  return Array.from(byId.values(), ({ merged }) => merged);
}

async function buildUiOverview(
  client,
  { limit = 50, cursor = null, archived = false, allProviders = true, includeSubagents = false } = {}
) {
  let connectionError = null;
  try {
    await client.ensureConnected({ autoStart: true });
  } catch (err) {
    connectionError = err.message;
  }

  const daemon = await client.getDaemonVersion();
  if (connectionError) {
    return {
      connected: false,
      error: connectionError,
      mode: client.mode,
      activeMode: client.activeMode,
      socketPath: client.socketPath,
      daemon,
      threads: [],
      nextCursor: null,
      loadedThreadIds: [],
      pendingApprovals: [],
      models: [],
      config: null,
      rateLimits: null,
      account: null,
    };
  }

  const threadListParams = { limit, archived, sortKey: "updated_at" };
  if (allProviders !== false) threadListParams.modelProviders = [];
  if (includeSubagents) threadListParams.sourceKinds = ALL_THREAD_SOURCE_KINDS;
  if (cursor) threadListParams.cursor = cursor;

  const [accountRes, rateRes, configRes, modelsRes, threadsRes, loadedRes] =
    await Promise.all([
      safeRpc(client, "account/read", { refreshToken: false }),
      safeRpc(client, "account/rateLimits/read", undefined),
      safeRpc(client, "config/read", { includeLayers: false }),
      safeRpc(client, "model/list", { limit: 50, includeHidden: false }),
      safeRpc(client, "thread/list", threadListParams),
      safeRpc(client, "thread/loaded/list", {}),
    ]);

  const rawThreads = Array.isArray(threadsRes.data?.data) ? threadsRes.data.data : [];
  const loadedIds = Array.isArray(loadedRes.data?.data)
    ? loadedRes.data.data
    : Array.isArray(loadedRes.data?.threadIds)
      ? loadedRes.data.threadIds
      : [];
  const loadedSet = new Set(loadedIds);

  const threads = dedupeThreadsById(rawThreads.map((t) => {
    const compact = compactThread(t);
    const live = client.threads.get(compact.id);
    return {
      ...compact,
      isLoaded: Boolean(t.isLoaded || loadedSet.has(compact.id)),
      activeTurnId: live?.activeTurnId || t.activeTurnId || null,
      liveStatus: live?.status ?? (compact.status?.type ??
        (typeof compact.status === "string" ? compact.status : null)),
    };
  }));

  const models = Array.isArray(modelsRes.data?.data)
    ? modelsRes.data.data.map((m) => ({
        id: m.id,
        model: m.model,
        displayName: m.displayName || m.id,
        description: m.description || "",
        isDefault: Boolean(m.isDefault),
        defaultReasoningEffort: m.defaultReasoningEffort || null,
        supportedReasoningEfforts: Array.isArray(m.supportedReasoningEfforts)
          ? m.supportedReasoningEfforts.map((e) =>
              typeof e === "string" ? e : e.reasoningEffort || e.effort || e.id || String(e)
            )
          : [],
      }))
    : [];

  return {
    connected: Boolean(client.transport && client.transport.connected && client.initialized),
    mode: client.mode,
    activeMode: client.activeMode,
    socketPath: client.socketPath,
    daemon,
    serverInfo: client.serverInfo,
    account: accountRes.ok ? accountRes.data : { error: accountRes.error },
    rateLimits: rateRes.ok ? rateRes.data : { error: rateRes.error },
    config: configRes.ok ? configRes.data?.config || configRes.data : null,
    models,
    threads,
    nextCursor: threadsRes.data?.nextCursor ?? null,
    loadedThreadIds: loadedIds,
    pendingApprovals: client.getPendingApprovals(),
  };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function matchesType(value, type) {
  switch (type) {
    case "string": return typeof value === "string" && value.trim() !== "" && !value.includes("\0");
    case "number": return Number.isFinite(value);
    case "integer": return Number.isSafeInteger(value) && value >= 0;
    case "object": return isObject(value);
    case "array": return Array.isArray(value);
    case "null": return value === null;
    default: return typeof value === type;
  }
}

const STRICT_TOOL_SCHEMAS = new Map(TOOLS.filter(({ name }) => [
  "codex_ui_update_config", "codex_ui_thread_action", "codex_ui_respond_approval",
  "codex_respond_approval", "codex_manage_thread", "codex_open_project",
  "codex_start_thread", "codex_create_worktree_thread", "codex_resume_thread",
  "codex_send_turn", "codex_poll_thread", "codex_steer_turn", "codex_interrupt_turn",
  "codex_review", "codex_rpc",
].includes(name)).map(({ name, inputSchema }) => {
  inputSchema.additionalProperties = false;
  return [name, inputSchema];
}));

function validateToolArgs(name, args) {
  const schema = STRICT_TOOL_SCHEMAS.get(name);
  if (!schema) return;
  if (!isObject(args)) throw new Error(`${name} arguments must be an object.`);
  for (const field of schema.required ?? []) {
    if (!Object.hasOwn(args, field) || args[field] === undefined) throw new Error(`${field} is required.`);
  }
  for (const [field, value] of Object.entries(args)) {
    if (!Object.hasOwn(schema.properties, field)) throw new Error(`Unexpected parameter: ${field}.`);
    const spec = schema.properties[field];
    if (value === undefined) continue;
    if (spec.enum && !spec.enum.includes(value)) {
      throw new Error(`${field} must be one of: ${spec.enum.join(", ")}.`);
    }
    const types = [spec.type].flat();
    if (!types.some((type) => matchesType(value, type)) ||
        (Array.isArray(value) && spec.items && value.some((item) => !matchesType(item, spec.items.type))) ||
        (field === "requestId" && typeof value === "number" && !Number.isSafeInteger(value))) {
      const labels = types.map((type) => type === "string" ? "non-empty string" : type);
      throw new Error(`${field} must be a valid ${labels.join(" or ")}.`);
    }
  }
}

async function openProject(client, targetPath) {
  if (!matchesType(targetPath, "string")) throw new Error("path must be a non-empty directory path.");
  const resolvedPath = path.resolve(targetPath);
  let info;
  try {
    info = await stat(resolvedPath);
  } catch (err) {
    throw new Error(`Project directory does not exist or is not accessible: ${resolvedPath}`, { cause: err });
  }
  if (!info.isDirectory()) throw new Error(`Project path is not a directory: ${resolvedPath}`);
  await execFileAsync(client.codexBin, ["app", resolvedPath], { timeout: 30000 });
  return { opened: true, path: resolvedPath };
}

function shellQuote(value) {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function buildApprovalResult(existing, args) {
  const method = existing.method;
  const requireOnly = (field) => {
    if (["decision", "answers", "rawResult"].some((key) => key !== field && args[key] !== undefined)) {
      throw new Error(`Only ${field} is accepted for '${method}' requests.`);
    }
  };

  if (method === "item/commandExecution/requestApproval" ||
      method === "item/fileChange/requestApproval" || method === "execCommandApproval" ||
      method === "applyPatchApproval") {
    requireOnly("decision");
    if (!APPROVAL_DECISIONS.includes(args.decision)) {
      throw new Error(`decision is required for '${method}' and must be one of: ${APPROVAL_DECISIONS.join(", ")}.`);
    }
    if (method === "item/commandExecution/requestApproval") {
      const available = existing.params?.availableDecisions;
      if ((Array.isArray(available) && !available.includes(args.decision)) ||
          (existing.params?.kind === "humanCommand" && args.decision === "acceptForSession")) {
        throw new Error(`decision '${args.decision}' is not available for this request.`);
      }
    }
    const legacy = method === "execCommandApproval" || method === "applyPatchApproval";
    return { decision: legacy ? LEGACY_DECISIONS[args.decision] : args.decision };
  }

  if (method === "item/tool/requestUserInput") {
    requireOnly("answers");
    if (!isObject(args.answers)) throw new Error("answers object is required for item/tool/requestUserInput requests.");
    const questionIds = Array.isArray(existing.params?.questions)
      ? new Set(existing.params.questions.map(({ id }) => id))
      : null;
    const entries = Object.entries(args.answers);
    if (!entries.length) throw new Error("answers must contain at least one answer.");
    const answers = Object.fromEntries(entries.map(([id, value]) => {
      if (!matchesType(id, "string") || (questionIds && !questionIds.has(id))) {
        throw new Error(`Unknown question ID: '${id}'.`);
      }
      const values = typeof value === "string" ? [value]
        : isObject(value) && Object.keys(value).length === 1 && Object.hasOwn(value, "answers")
          ? value.answers
          : value;
      if (!Array.isArray(values) || !values.length || values.some((v) => !matchesType(v, "string"))) {
        throw new Error(`Answer for '${id}' must be a non-empty string or an array of non-empty strings.`);
      }
      return [id, { answers: values }];
    }));
    if (questionIds && entries.length !== questionIds.size) {
      throw new Error("Provide an answer for each requested question.");
    }
    return { answers };
  }

  requireOnly("rawResult");
  if (!isObject(args.rawResult)) throw new Error(`rawResult is required for '${method}' requests.`);
  return args.rawResult;
}

async function runTurnAndOptionallyWait(client, threadId, params, { wait, timeoutSec, emitProgress, verbose = false }) {
  let res;
  try {
    res = await client.request("turn/start", params);
  } catch (err) {
    if (err.code !== "CODEX_BRIDGE_DISCONNECTED") throw err;
    // No response means we cannot safely attribute an existing turn to this call.
    return { started: null, threadId, turnId: null, status: "disconnected", error: err.message };
  }
  const turnId = res?.turn?.id;
  if (!turnId) throw new Error("Codex turn/start returned no turn ID.");
  client.recordTurn(threadId, res.turn);

  if (!wait) {
    return { started: true, ...client.getTurnSnapshot(threadId, turnId, { verbose }) };
  }

  let progressCount = 0;
  let lastEmit = 0;
  const onProgress = (evt) => {
    if (!emitProgress || evt.threadId !== threadId) return;
    const now = Date.now();
    if (now - lastEmit < 1200) return;
    lastEmit = now;
    progressCount += 1;
    emitProgress(progressCount, evt.message || `Codex streaming (${evt.kind})...`);
  };

  if (emitProgress) {
    client.on("progress", onProgress);
  }

  let snap;
  try {
    const timeoutMs = Math.min(600, Math.max(1, Number(timeoutSec ?? 120))) * 1000;
    snap = await client.waitForTurn(threadId, turnId, timeoutMs, { verbose });
  } finally {
    if (emitProgress) {
      client.off("progress", onProgress);
    }
  }

  if (snap.status === "completed" && !snap.assistantText) {
    try {
      const full = await client.request("thread/read", {
        threadId,
        includeTurns: true,
      });
      const match = (full?.thread?.turns || []).find((t) => t.id === turnId);
      if (match && Array.isArray(match.items)) {
        const summaries = match.items.map(summarizeItem).filter(Boolean);
        if (verbose) {
          snap.items = summaries;
        } else {
          const compact = summaries.map(compactTurnItem).filter(Boolean);
          if (compact.length > 0) snap.itemSummary = compact;
        }
        snap.assistantText = summaries
          .filter((x) => x.type === "agentMessage" && x.text)
          .map((x) => x.text)
          .join("\n\n");
      }
    } catch {
      // ignore fallback hydration errors
    }
  }
  return snap;
}

function summarizeUiItem(item) {
  const s = summarizeItem(item);
  if (s && typeof s.outputPreview === "string" && s.outputPreview.length > 800) {
    return { ...s, outputPreview: s.outputPreview.slice(-800) };
  }
  return s;
}

function summarizeTurnForUi(turn, fallbackView = "full") {
  return {
    id: turn.id,
    status: turn.status,
    error: turn.error || null,
    startedAt: turn.startedAt ?? null,
    completedAt: turn.completedAt ?? null,
    durationMs: turn.durationMs ?? null,
    itemsView: turn.itemsView || fallbackView,
    items: Array.isArray(turn.items)
      ? turn.items.map(summarizeUiItem).filter(Boolean)
      : [],
  };
}

/**
 * Execute an MCP tool call. Returns `{ data, structuredContent? }`.
 */
export async function executeTool(client, name, args = {}, ctx = {}) {
  if (name === "codex_rpc" && client.enableRawRpc !== true && ctx.enableRawRpc !== true) {
    throw new Error("codex_rpc is disabled. Set CODEX_BRIDGE_ENABLE_RAW_RPC=1 in the bridge server environment and restart it to enable raw RPC.");
  }
  validateToolArgs(name, args);
  switch (name) {
    case "codex_control_center": {
      const overview = await buildUiOverview(client, { limit: 50, allProviders: true });
      const payload = {
        ...overview,
        initialTab: args.tab || "threads",
      };
      const summary = overview.connected
        ? `Codex Bridge connected (${overview.activeMode}). Threads: ${overview.threads.length} (${overview.loadedThreadIds.length} loaded), pending approvals: ${overview.pendingApprovals.length}.`
        : `Codex Bridge disconnected: ${overview.error || "daemon unavailable"}.`;
      return {
        text: summary,
        structuredContent: payload,
      };
    }

    case "codex_ui_overview": {
      const data = await buildUiOverview(client, {
        limit: args.limit ?? 50,
        cursor: args.cursor || null,
        archived: Boolean(args.archived),
        allProviders: args.allProviders !== false,
        includeSubagents: Boolean(args.includeSubagents),
      });
      return { text: "ok", data, structuredContent: data };
    }

    case "codex_ui_update_config": {
      const edits = [];
      if (args.model !== undefined) {
        edits.push({
          keyPath: "model",
          value: args.model,
          mergeStrategy: "replace",
        });
      }
      if (args.reasoningEffort !== undefined) {
        if (args.reasoningEffort !== null && !STANDARD_REASONING_EFFORTS.includes(args.reasoningEffort)) {
          // Newer Codex versions can advertise additional model-specific efforts.
          const models = await client.request("model/list", { limit: 50, includeHidden: false });
          const supported = models?.data?.some((model) =>
            model.supportedReasoningEfforts?.some((entry) =>
              (entry.reasoningEffort ?? entry) === args.reasoningEffort
            )
          );
          if (!supported) throw new Error(`Unsupported reasoningEffort: '${args.reasoningEffort}'.`);
        }
        edits.push({
          keyPath: "model_reasoning_effort",
          value: args.reasoningEffort,
          mergeStrategy: "replace",
        });
      }
      if (edits.length === 0) {
        throw new Error("Provide at least one of model or reasoningEffort.");
      }
      const writeRes = await client.request("config/batchWrite", {
        edits,
        reloadUserConfig: true,
      });
      const overview = await buildUiOverview(client, { limit: 25 });
      const data = { writeRes, overview };
      return { text: "ok", data, structuredContent: data };
    }

    case "codex_open_project": {
      return { data: await openProject(client, args.path) };
    }

    case "codex_ui_thread_action": {
      if (args.action === "openDesktop") {
        const res = await client.request("thread/read", { threadId: args.threadId, includeTurns: false });
        const cwd = res?.thread?.cwd;
        if (!cwd) throw new Error(`Thread '${args.threadId}' has no project directory to open.`);
        const data = await openProject(client, cwd);
        return { text: "ok", data, structuredContent: data };
      }
      if (args.action === "readTurnItems") {
        if (!args.turnId) throw new Error("turnId is required for readTurnItems.");
        const limit = Math.min(200, Math.max(1, Number(args.limit ?? 100)));
        const params = { threadId: args.threadId, turnId: args.turnId, limit };
        if (args.cursor) params.cursor = args.cursor;
        const res = await client.request("thread/items/list", params);
        const entries = Array.isArray(res?.data) ? res.data : [];
        const items = entries
          .map((entry) => {
            if (entry && typeof entry === "object" && entry.item && typeof entry.item === "object") {
              return summarizeUiItem({
                ...entry.item,
                startedAtMs: entry.startedAtMs ?? entry.item.startedAtMs ?? null,
                completedAtMs: entry.completedAtMs ?? entry.item.completedAtMs ?? null,
              });
            }
            return summarizeUiItem(entry);
          })
          .filter(Boolean);
        const data = {
          threadId: args.threadId,
          turnId: args.turnId,
          items,
          nextCursor: res?.nextCursor ?? null,
        };
        return { text: "ok", data, structuredContent: data };
      }
      if (args.action === "read") {
        const limit = Math.min(50, Math.max(1, Number(args.limit ?? 15)));
        const turnsParams = { threadId: args.threadId, limit, itemsView: "summary" };
        if (args.cursor) turnsParams.cursor = args.cursor;

        const [metaRes, turnsRes] = await Promise.all([
          client.request("thread/read", { threadId: args.threadId, includeTurns: false }),
          client.request("thread/turns/list", turnsParams).catch((err) => ({ __fallbackErr: err })),
        ]);

        if (turnsRes && !turnsRes.__fallbackErr && Array.isArray(turnsRes.data)) {
          const ordered = [...turnsRes.data].reverse();
          const turns = ordered.map((turn) => summarizeTurnForUi(turn, "summary"));
          const allSummary = turns.length > 0 && turns.every((t) => t.itemsView === "summary");
          const stats = {
            turnCount: turns.length,
            hasMoreTurns: Boolean(turnsRes.nextCursor),
            firstStartedAt: turns.find((t) => t.startedAt != null)?.startedAt ?? null,
            lastCompletedAt: [...turns].reverse().find((t) => t.completedAt != null)?.completedAt ?? null,
          };
          if (!allSummary) {
            let toolCallCount = 0;
            let commandCount = 0;
            let fileChangeCount = 0;
            for (const turn of turns) {
              for (const item of turn.items) {
                switch (item?.type) {
                  case "commandExecution": commandCount++; toolCallCount++; break;
                  case "fileChange": fileChangeCount++; toolCallCount++; break;
                  case "mcpToolCall":
                  case "dynamicToolCall":
                  case "collabAgentToolCall":
                  case "webSearch": toolCallCount++; break;
                }
              }
            }
            stats.toolCallCount = toolCallCount;
            stats.commandCount = commandCount;
            stats.fileChangeCount = fileChangeCount;
          }
          const data = {
            thread: metaRes?.thread ? compactThread(metaRes.thread) : { id: args.threadId },
            totalTurns: turns.length,
            turns,
            turnsNextCursor: turnsRes.nextCursor ?? null,
            paginated: true,
            stats,
          };
          return { text: "ok", data, structuredContent: data };
        }

        const readRes = await executeTool(client, "codex_read_thread", {
          threadId: args.threadId,
          mode: "summary",
          lastTurns: 20,
        });
        return { text: "ok", data: readRes.data, structuredContent: readRes.data };
      }
      if (args.action === "interrupt") {
        const res = await executeTool(client, "codex_interrupt_turn", {
          threadId: args.threadId,
        });
        return { text: "ok", data: res.data, structuredContent: res.data };
      }
      const res = await executeTool(client, "codex_manage_thread", {
        action: args.action,
        threadId: args.threadId,
        name: args.name,
      });
      return { text: "ok", data: res.data, structuredContent: res.data };
    }

    case "codex_ui_respond_approval": {
      const res = await executeTool(client, "codex_respond_approval", {
        action: "respond",
        requestId: args.requestId,
        epoch: args.epoch,
        decision: args.decision,
        answers: args.answers,
        rawResult: args.rawResult,
      });
      return { text: "ok", data: res.data, structuredContent: res.data };
    }

    case "codex_status": {
      const autoStart = args.autoStart !== false;
      await client.ensureConnected({ autoStart });
      const daemon = await client.getDaemonVersion();
      const account = await safeRpc(client, "account/read", { refreshToken: false });
      const rateLimits =
        args.includeRateLimits !== false
          ? await safeRpc(client, "account/rateLimits/read", undefined)
          : null;
      return {
        data: {
          connected: Boolean(client.transport && client.transport.connected && client.initialized),
          mode: client.mode,
          activeMode: client.activeMode,
          socketPath: client.socketPath,
          codexBin: client.codexBin,
          daemon,
          serverInfo: client.serverInfo,
          account: account.ok ? account.data : { error: account.error },
          rateLimits: rateLimits
            ? rateLimits.ok
              ? rateLimits.data
              : { error: rateLimits.error }
            : undefined,
          pendingApprovals: client.getPendingApprovals(),
        },
      };
    }

    case "codex_list_models": {
      const params = {};
      if (args.limit != null) params.limit = args.limit;
      if (args.includeHidden != null) params.includeHidden = args.includeHidden;
      const res = await client.request("model/list", params);
      return { data: res };
    }

    case "codex_list_threads": {
      if (args.loadedOnly) {
        const params = {};
        if (args.limit != null) params.limit = args.limit;
        if (args.cursor != null) params.cursor = args.cursor;
        return { data: await client.request("thread/loaded/list", params) };
      }
      const params = { limit: args.limit ?? 20, sortKey: "updated_at" };
      if (args.allProviders !== false) params.modelProviders = [];
      if (args.includeSubagents) params.sourceKinds = ALL_THREAD_SOURCE_KINDS;
      if (args.cwd) params.cwd = args.cwd;
      if (args.searchTerm) params.searchTerm = args.searchTerm;
      if (args.archived !== undefined) params.archived = args.archived;
      if (args.cursor) params.cursor = args.cursor;

      const res = await client.request("thread/list", params);
      let list = Array.isArray(res?.data) ? dedupeThreadsById(res.data).map(compactThread) : [];
      if (args.parentThreadId) {
        list = list.filter((t) => t.parentThreadId === args.parentThreadId);
      }
      return {
        data: {
          data: list,
          nextCursor: res?.nextCursor ?? null,
        },
      };
    }

    case "codex_read_thread": {
      const mode = args.mode || "summary";
      if (mode === "turns") {
        const params = { threadId: args.threadId };
        if (args.limit != null) params.limit = args.limit;
        if (args.cursor != null) params.cursor = args.cursor;
        return { data: await client.request("thread/turns/list", params) };
      }
      if (mode === "items") {
        const params = { threadId: args.threadId };
        if (args.turnId) params.turnId = args.turnId;
        if (args.limit != null) params.limit = args.limit;
        if (args.cursor != null) params.cursor = args.cursor;
        return { data: await client.request("thread/items/list", params) };
      }

      const includeTurns = mode !== "metadata";
      const lastTurns = Math.max(1, Number(args.lastTurns ?? 5));
      const res = await client.request("thread/read", {
        threadId: args.threadId,
        includeTurns,
      });
      const thread = res?.thread;
      if (!thread) return { data: res };
      const out = {
        thread: compactThread(thread),
        totalTurns: Array.isArray(thread.turns) ? thread.turns.length : 0,
      };
      if (mode === "summary") {
        const stats = {
          turnCount: out.totalTurns, toolCallCount: 0, commandCount: 0, fileChangeCount: 0,
          firstStartedAt: null, lastCompletedAt: null,
        };
        for (const turn of Array.isArray(thread.turns) ? thread.turns : []) {
          stats.firstStartedAt ??= turn.startedAt ?? null;
          if (turn.completedAt != null) stats.lastCompletedAt = turn.completedAt;
          for (const item of Array.isArray(turn.items) ? turn.items : []) {
            switch (item?.type) {
              case "commandExecution": stats.commandCount++; stats.toolCallCount++; break;
              case "fileChange": stats.fileChangeCount++; stats.toolCallCount++; break;
              case "mcpToolCall":
              case "dynamicToolCall":
              case "collabAgentToolCall":
              case "webSearch": stats.toolCallCount++; break;
            }
          }
        }
        out.stats = stats;
      }
      if (includeTurns && Array.isArray(thread.turns)) {
        out.turns = thread.turns.slice(-lastTurns).map((turn) => ({
          id: turn.id,
          status: turn.status,
          error: turn.error || null,
          startedAt: turn.startedAt ?? null,
          completedAt: turn.completedAt ?? null,
          durationMs: turn.durationMs ?? null,
          items: Array.isArray(turn.items)
            ? turn.items.map(summarizeItem).filter(Boolean)
            : [],
        }));
      }
      return { data: out };
    }

    case "codex_start_thread": {
      const params = {};
      if (args.cwd) params.cwd = args.cwd;
      if (args.model) params.model = args.model;
      if (args.sandbox) params.sandbox = args.sandbox;
      if (args.approvalPolicy) params.approvalPolicy = args.approvalPolicy;
      if (args.developerInstructions) params.developerInstructions = args.developerInstructions;
      if (args.ephemeral !== undefined) params.ephemeral = args.ephemeral;

      const res = await client.request("thread/start", params);
      const thread = compactThread(res?.thread);
      const threadId = thread?.id;
      if (!threadId) throw new Error("Codex thread/start returned no thread ID.");
      const cwd = thread.cwd || res?.cwd || args.cwd || null;
      client._getThreadState(threadId);
      const op = client.recordOperation("start_thread", { threadId, cwd });
      if (args.name) {
        await client.request("thread/name/set", { threadId, name: args.name });
        thread.name = args.name;
      }
      let desktop;
      if (args.openInDesktop) {
        try {
          desktop = await openProject(client, cwd);
        } catch (err) {
          throw new Error(`Thread '${threadId}' was created (${op.operationId}), but Codex Desktop could not open the project: ${err.message}`, { cause: err });
        }
      }
      return {
        data: {
          operationId: op.operationId,
          thread,
          model: res?.model ?? null,
          cwd,
          sandbox: res?.sandbox ?? null,
          approvalPolicy: res?.approvalPolicy ?? null,
          ...(desktop && { desktop }),
        },
      };
    }

    case "codex_create_worktree_thread": {
      const wt = await createGitWorktree({
        repoPath: args.repoPath,
        ref: args.ref || "HEAD",
        newBranch: args.newBranch || null,
        worktreePath: args.worktreePath || null,
      });
      const op = client.recordOperation("create_worktree_thread", {
        threadId: null,
        repoRoot: wt.repoRoot,
        worktreePath: wt.worktreePath,
        commit: wt.commit,
        branch: wt.branch,
      });

      try {
        const startParams = { cwd: wt.worktreePath };
        if (args.model) startParams.model = args.model;
        if (args.sandbox) startParams.sandbox = args.sandbox;
        if (args.approvalPolicy) startParams.approvalPolicy = args.approvalPolicy;
        const startRes = await client.request("thread/start", startParams);
        const thread = compactThread(startRes?.thread);
        const threadId = thread?.id;
        if (!threadId) throw new Error("Codex thread/start returned no thread ID.");
        op.threadId = threadId;
        client._getThreadState(threadId);
        if (args.name) {
          await client.request("thread/name/set", { threadId, name: args.name });
          thread.name = args.name;
        }

        const desktop = args.openInDesktop ? await openProject(client, wt.worktreePath) : null;
        const turn = args.prompt ? await runTurnAndOptionallyWait(
          client,
          threadId,
          { threadId, input: buildUserInput(args.prompt) },
          {
            wait: args.wait !== false,
            timeoutSec: args.timeoutSec ?? 120,
            emitProgress: ctx.emitProgress,
            verbose: Boolean(args.verbose),
          }
        ) : null;

        return { data: {
          operationId: op.operationId,
          worktree: wt,
          thread,
          turn,
          ...(desktop && { desktop }),
        } };
      } catch (err) {
        const git = `git -C ${shellQuote(wt.repoRoot)} worktree`;
        const target = shellQuote(wt.worktreePath);
        const cleanup = `${git} unlock -- ${target} && ${git} remove -- ${target}`;
        const threadInfo = op.threadId ? `, threadId=${op.threadId}` : "";
        throw new Error(
          `Worktree was created, but setup did not finish: ${err.message}\n` +
          `operationId=${op.operationId}, worktreePath=${wt.worktreePath}, branch=${wt.branch || "(detached)"}, commit=${wt.commit}${threadInfo}.\n` +
          `To remove it after checking for changes: ${cleanup}`,
          { cause: err }
        );
      }
    }

    case "codex_resume_thread": {
      const params = { threadId: args.threadId, excludeTurns: true };
      if (args.cwd) params.cwd = args.cwd;
      if (args.model) params.model = args.model;
      if (args.sandbox) params.sandbox = args.sandbox;
      if (args.approvalPolicy) params.approvalPolicy = args.approvalPolicy;

      const res = await client.request("thread/resume", params);
      if (res?.thread?.id) client._getThreadState(res.thread.id);
      return {
        data: {
          thread: compactThread(res?.thread),
          model: res?.model ?? null,
          cwd: res?.cwd ?? null,
          sandbox: res?.sandbox ?? null,
          approvalPolicy: res?.approvalPolicy ?? null,
        },
      };
    }

    case "codex_send_turn": {
      const threadId = args.threadId;
      await ensureThreadAttached(client, threadId);

      const params = {
        threadId,
        input: buildUserInput(args.prompt, args.localImages),
      };
      if (args.cwd) params.cwd = args.cwd;
      if (args.model) params.model = args.model;
      if (args.effort) params.effort = args.effort;
      if (args.approvalPolicy) params.approvalPolicy = args.approvalPolicy;
      if (args.outputSchema) params.outputSchema = args.outputSchema;

      const result = await runTurnAndOptionallyWait(client, threadId, params, {
        wait: args.wait !== false,
        timeoutSec: args.timeoutSec ?? 120,
        emitProgress: ctx.emitProgress,
        verbose: Boolean(args.verbose),
      });
      return { data: result };
    }

    case "codex_poll_thread": {
      const threadId = args.threadId;
      await ensureThreadAttached(client, threadId);
      const st = client._getThreadState(threadId);
      const turnId = args.turnId || st.activeTurnId || st.lastTurnId;
      const waitSec = Math.min(300, Math.max(0, Number(args.waitSec ?? 0)));
      const verbose = Boolean(args.verbose);
      const data = waitSec > 0 && turnId
        ? await client.waitForTurn(threadId, turnId, waitSec * 1000, { verbose })
        : client.getTurnSnapshot(threadId, turnId, { verbose });
      return { data };
    }

    case "codex_steer_turn": {
      const threadId = args.threadId;
      await ensureThreadAttached(client, threadId);
      const st = client._getThreadState(threadId);
      const expectedTurnId = args.expectedTurnId || st.activeTurnId;
      if (!expectedTurnId) {
        throw new Error(
          `No active turn tracked for thread '${threadId}'. Provide expectedTurnId or start a new turn with codex_send_turn.`
        );
      }
      const res = await client.request("turn/steer", {
        threadId,
        expectedTurnId,
        input: buildUserInput(args.prompt, args.localImages),
      });
      return { data: res };
    }

    case "codex_interrupt_turn": {
      const threadId = args.threadId;
      await ensureThreadAttached(client, threadId);
      const st = client._getThreadState(threadId);
      const turnId = args.turnId || st.activeTurnId;
      if (!turnId) {
        throw new Error(
          `No active turn tracked for thread '${threadId}'. Provide turnId explicitly if a turn is running.`
        );
      }
      const res = await client.request("turn/interrupt", { threadId, turnId });
      return { data: res };
    }

    case "codex_review": {
      const threadId = args.threadId;
      await ensureThreadAttached(client, threadId);
      let target;
      switch (args.targetType) {
        case "uncommittedChanges":
          target = { type: "uncommittedChanges" };
          break;
        case "baseBranch":
          if (!args.branch) throw new Error("branch is required for targetType='baseBranch'.");
          target = { type: "baseBranch", branch: args.branch };
          break;
        case "commit":
          if (!args.sha) throw new Error("sha is required for targetType='commit'.");
          target = { type: "commit", sha: args.sha, title: args.title ?? null };
          break;
        case "custom":
          if (!args.instructions) {
            throw new Error("instructions is required for targetType='custom'.");
          }
          target = { type: "custom", instructions: args.instructions };
          break;
        default:
          throw new Error(`Unsupported targetType: ${args.targetType}`);
      }

      const res = await client.request("review/start", { threadId, target });
      const turnId = res?.turn?.id;
      client.recordTurn(threadId, res?.turn);
      const wait = args.wait !== false;
      const verbose = Boolean(args.verbose);
      if (!wait || !turnId) {
        return { data: { started: true, ...client.getTurnSnapshot(threadId, turnId, { verbose }), raw: res } };
      }
      const timeoutMs = Math.min(600, Math.max(1, Number(args.timeoutSec ?? 120))) * 1000;
      return { data: await client.waitForTurn(threadId, turnId, timeoutMs, { verbose }) };
    }

    case "codex_manage_thread": {
      const { action, threadId } = args;
      const actionFields = {
        fork: ["lastTurnId", "cwd", "model", "name"],
        rename: ["name"],
        revert: ["beforeTurnId"],
      };
      for (const [field, value] of Object.entries(args)) {
        if (value !== undefined && field !== "action" && field !== "threadId" &&
            !(actionFields[action] || []).includes(field)) {
          throw new Error(`${field} is not valid for action='${action}'.`);
        }
      }
      switch (action) {
        case "fork": {
          const params = { threadId, excludeTurns: true };
          if (args.lastTurnId) params.lastTurnId = args.lastTurnId;
          if (args.cwd) params.cwd = args.cwd;
          if (args.model) params.model = args.model;
          const res = await client.request("thread/fork", params);
          if (res?.thread?.id) {
            client._getThreadState(res.thread.id);
            if (args.name) {
              await client.request("thread/name/set", {
                threadId: res.thread.id,
                name: args.name,
              });
            }
          }
          const thread = compactThread(res?.thread);
          if (thread?.id && args.name) thread.name = args.name;
          return { data: { forked: true, thread } };
        }
        case "compact": {
          const res = await client.request("thread/compact/start", { threadId });
          return { data: { compactStarted: true, threadId, raw: res } };
        }
        case "rename": {
          if (!args.name) throw new Error("name is required for action='rename'.");
          const res = await client.request("thread/name/set", { threadId, name: args.name });
          return { data: { renamed: true, threadId, name: args.name, raw: res } };
        }
        case "archive": {
          const res = await client.request("thread/archive", { threadId });
          return { data: { archived: true, threadId, raw: res } };
        }
        case "unarchive": {
          const res = await client.request("thread/unarchive", { threadId });
          return { data: { unarchived: true, threadId, raw: res } };
        }
        case "revert": {
          if (!args.beforeTurnId) {
            throw new Error("beforeTurnId is required for action='revert'.");
          }
          const res = await client.request("thread/revert", {
            threadId,
            beforeTurnId: args.beforeTurnId,
          });
          return { data: { reverted: true, threadId, beforeTurnId: args.beforeTurnId, raw: res } };
        }
        case "delete": {
          const res = await client.request("thread/delete", { threadId });
          client.threads.delete(threadId);
          return { data: { deleted: true, threadId, raw: res } };
        }
        default:
          throw new Error(`Unsupported action: ${action}`);
      }
    }

    case "codex_respond_approval": {
      if (args.action === "list") {
        if (Object.keys(args).some((key) => key !== "action" && key !== "threadId")) {
          throw new Error("Only threadId may be supplied with action='list'.");
        }
        return { data: { pendingApprovals: client.getPendingApprovals(args.threadId || null) } };
      }
      if (args.threadId !== undefined) throw new Error("threadId is only valid with action='list'.");
      if (args.requestId === undefined || args.requestId === null) {
        throw new Error("requestId is required when action='respond'.");
      }
      const existing = client.pendingApprovals.get(String(args.requestId));
      if (!existing) {
        throw new Error(`No pending server request with id '${args.requestId}'.`);
      }

      const result = buildApprovalResult(existing, args);
      const responded = client.respondServerRequest(args.requestId, result, args.epoch);
      const waitSec = Math.min(300, Math.max(0, Number(args.waitSec ?? 0)));
      const tid = approvalThreadId(responded.params);
      if (waitSec > 0 && tid) {
        const st = client._getThreadState(tid);
        const turnId = responded.params?.turnId || st.activeTurnId || st.lastTurnId;
        if (turnId) {
          const snapshot = await client.waitForTurn(tid, turnId, waitSec * 1000);
          return {
            data: {
              responded: { id: responded.id, method: responded.method, result },
              snapshot,
            },
          };
        }
      }
      return {
        data: {
          responded: { id: responded.id, method: responded.method, result },
          remainingApprovals: client.getPendingApprovals(tid || null),
        },
      };
    }

    case "codex_rpc": {
      const timeoutMs = Math.min(300, Math.max(1, Number(args.timeoutSec ?? 30))) * 1000;
      const res = await client.request(args.method, args.params, timeoutMs);
      return { data: res };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
