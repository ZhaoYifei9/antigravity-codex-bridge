import { compactThread, summarizeItem } from "./codex-client.mjs";
import { buildUserInput } from "./validators.mjs";
import { createGitWorktree } from "./worktrees.mjs";

export const APP_UI_URI = "ui://codex-bridge/app.html";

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
        timeoutSec: { type: "number", description: "Max wait seconds (default 120)." },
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
          description: "Max wait seconds when wait=true (default 120, max 600).",
        },
      },
    },
  },
  {
    name: "codex_poll_thread",
    description:
      "Inspect live status, accumulated assistant output, items, plan, diff, context window usage, and pending approvals for a thread. Optionally wait up to waitSec seconds for completion or approval.",
    inputSchema: {
      type: "object",
      required: ["threadId"],
      properties: {
        threadId: { type: "string", description: "Thread ID to poll." },
        turnId: { type: "string", description: "Optional specific turn ID." },
        waitSec: {
          type: "number",
          description: "Optional seconds to wait for turn completion or approval (default 0, max 300).",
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
        timeoutSec: { type: "number", description: "Max wait seconds (default 180)." },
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
        decision: {
          type: "string",
          enum: ["accept", "acceptForSession", "decline", "cancel"],
          description: "Decision for command execution or file change approval requests.",
        },
        answers: {
          type: "object",
          description: "For item/tool/requestUserInput: map of questionId -> string or string[].",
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
      "Raw escape hatch to call any Codex App-Server JSON-RPC method directly (e.g. config/read, skills/list, account/rateLimits/read, thread/goal/get).",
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
        archived: { type: "boolean" },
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
    description: "App-only: perform thread actions (read, interrupt, archive, unarchive, compact, fork, rename).",
    _meta: APP_ONLY_META,
    inputSchema: {
      type: "object",
      required: ["action", "threadId"],
      properties: {
        action: {
          type: "string",
          enum: ["read", "interrupt", "archive", "unarchive", "compact", "fork", "rename"],
        },
        threadId: { type: "string" },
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
        decision: { type: "string", enum: ["accept", "acceptForSession", "decline", "cancel"] },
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

async function buildUiOverview(client, { limit = 25, archived = false } = {}) {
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
      loadedThreadIds: [],
      pendingApprovals: [],
      models: [],
      config: null,
      rateLimits: null,
      account: null,
    };
  }

  const [accountRes, rateRes, configRes, modelsRes, threadsRes, loadedRes] =
    await Promise.all([
      safeRpc(client, "account/read", { refreshToken: false }),
      safeRpc(client, "account/rateLimits/read", undefined),
      safeRpc(client, "config/read", { includeLayers: false }),
      safeRpc(client, "model/list", { limit: 50, includeHidden: false }),
      safeRpc(client, "thread/list", { limit, archived }),
      safeRpc(client, "thread/loaded/list", {}),
    ]);

  const rawThreads = Array.isArray(threadsRes.data?.data) ? threadsRes.data.data : [];
  const loadedIds = Array.isArray(loadedRes.data?.data)
    ? loadedRes.data.data
    : Array.isArray(loadedRes.data?.threadIds)
      ? loadedRes.data.threadIds
      : [];
  const loadedSet = new Set(loadedIds);

  const threads = rawThreads.map((t) => {
    const compact = compactThread(t);
    const live = client.threads.get(compact.id);
    return {
      ...compact,
      isLoaded: loadedSet.has(compact.id),
      activeTurnId: live?.activeTurnId || null,
      liveStatus: live?.status || null,
    };
  });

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
    loadedThreadIds: loadedIds,
    pendingApprovals: client.getPendingApprovals(),
  };
}

function buildApprovalResult(existing, args) {
  if (args.rawResult && typeof args.rawResult === "object") {
    return args.rawResult;
  }
  if (existing.method === "item/tool/requestUserInput") {
    if (!args.answers || typeof args.answers !== "object") {
      throw new Error("answers object is required for item/tool/requestUserInput requests.");
    }
    const normalized = {};
    for (const [qid, val] of Object.entries(args.answers)) {
      if (Array.isArray(val)) {
        normalized[qid] = { answers: val.map(String) };
      } else if (val && typeof val === "object" && Array.isArray(val.answers)) {
        normalized[qid] = { answers: val.answers.map(String) };
      } else {
        normalized[qid] = { answers: [String(val)] };
      }
    }
    return { answers: normalized };
  }
  if (!args.decision) {
    throw new Error(
      `decision ('accept'|'acceptForSession'|'decline'|'cancel') or rawResult is required for '${existing.method}'.`
    );
  }
  return { decision: args.decision };
}

async function runTurnAndOptionallyWait(client, threadId, params, { wait, timeoutSec, emitProgress }) {
  const res = await client.request("turn/start", params);
  const turnId = res?.turn?.id;
  if (turnId) {
    const st = client._getThreadState(threadId);
    st.activeTurnId = turnId;
    st.lastTurnId = turnId;
    st.lastTurnStatus = res?.turn?.status || "inProgress";
  }

  if (!wait || !turnId) {
    return {
      started: true,
      threadId,
      turnId: turnId || null,
      status: res?.turn?.status || "inProgress",
    };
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

  try {
    const timeoutMs = Math.min(600, Math.max(1, Number(timeoutSec ?? 120))) * 1000;
    await client.waitForTurn(threadId, turnId, timeoutMs);
  } finally {
    if (emitProgress) {
      client.off("progress", onProgress);
    }
  }

  const snap = client.getTurnSnapshot(threadId, turnId);
  if (snap.status === "completed" && !snap.assistantText) {
    try {
      const full = await client.request("thread/read", {
        threadId,
        includeTurns: true,
      });
      const match = (full?.thread?.turns || []).find((t) => t.id === turnId);
      if (match && Array.isArray(match.items)) {
        const summaries = match.items.map(summarizeItem).filter(Boolean);
        snap.items = summaries;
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

/**
 * Execute an MCP tool call. Returns `{ data, structuredContent? }`.
 */
export async function executeTool(client, name, args = {}, ctx = {}) {
  switch (name) {
    case "codex_control_center": {
      const overview = await buildUiOverview(client, { limit: 25 });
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
        limit: args.limit ?? 25,
        archived: Boolean(args.archived),
      });
      return { data, structuredContent: data };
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
      return { data: { writeRes, overview }, structuredContent: { writeRes, overview } };
    }

    case "codex_ui_thread_action": {
      if (args.action === "read") {
        const readRes = await executeTool(client, "codex_read_thread", {
          threadId: args.threadId,
          mode: "summary",
          lastTurns: 8,
        });
        return { data: readRes.data, structuredContent: readRes.data };
      }
      if (args.action === "interrupt") {
        const res = await executeTool(client, "codex_interrupt_turn", {
          threadId: args.threadId,
        });
        return { data: res.data, structuredContent: res.data };
      }
      const res = await executeTool(client, "codex_manage_thread", {
        action: args.action,
        threadId: args.threadId,
        name: args.name,
      });
      return { data: res.data, structuredContent: res.data };
    }

    case "codex_ui_respond_approval": {
      const res = await executeTool(client, "codex_respond_approval", {
        action: "respond",
        requestId: args.requestId,
        decision: args.decision,
        answers: args.answers,
        rawResult: args.rawResult,
      });
      return { data: res.data, structuredContent: res.data };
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
      const params = { limit: args.limit ?? 20 };
      if (args.cwd) params.cwd = args.cwd;
      if (args.searchTerm) params.searchTerm = args.searchTerm;
      if (args.archived !== undefined) params.archived = args.archived;
      if (args.cursor) params.cursor = args.cursor;

      const res = await client.request("thread/list", params);
      let list = Array.isArray(res?.data) ? res.data.map(compactThread) : [];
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
      if (includeTurns && Array.isArray(thread.turns)) {
        out.turns = thread.turns.slice(-lastTurns).map((turn) => ({
          id: turn.id,
          status: turn.status,
          error: turn.error || null,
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
      const threadId = res?.thread?.id;
      if (threadId) {
        client._getThreadState(threadId);
        if (args.name) {
          await client.request("thread/name/set", { threadId, name: args.name });
        }
      }
      const op = client.recordOperation("start_thread", { threadId, cwd: args.cwd || null });
      return {
        data: {
          operationId: op.operationId,
          thread: compactThread(res?.thread),
          model: res?.model ?? null,
          cwd: res?.cwd ?? null,
          sandbox: res?.sandbox ?? null,
          approvalPolicy: res?.approvalPolicy ?? null,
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

      const startParams = { cwd: wt.worktreePath };
      if (args.model) startParams.model = args.model;
      if (args.sandbox) startParams.sandbox = args.sandbox;
      if (args.approvalPolicy) startParams.approvalPolicy = args.approvalPolicy;

      const startRes = await client.request("thread/start", startParams);
      const threadId = startRes?.thread?.id;
      if (threadId) {
        client._getThreadState(threadId);
        if (args.name) {
          await client.request("thread/name/set", { threadId, name: args.name });
        }
      }

      let turnResult = null;
      if (args.prompt && threadId) {
        turnResult = await runTurnAndOptionallyWait(
          client,
          threadId,
          {
            threadId,
            input: buildUserInput(args.prompt),
          },
          {
            wait: args.wait !== false,
            timeoutSec: args.timeoutSec ?? 120,
            emitProgress: ctx.emitProgress,
          }
        );
      }

      const op = client.recordOperation("create_worktree_thread", {
        threadId,
        worktreePath: wt.worktreePath,
        commit: wt.commit,
        branch: wt.branch,
      });

      return {
        data: {
          operationId: op.operationId,
          worktree: wt,
          thread: compactThread(startRes?.thread),
          turn: turnResult,
        },
      };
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
      });
      return { data: result };
    }

    case "codex_poll_thread": {
      const threadId = args.threadId;
      await ensureThreadAttached(client, threadId);
      const st = client._getThreadState(threadId);
      const turnId = args.turnId || st.activeTurnId || st.lastTurnId;
      const waitSec = Math.min(300, Math.max(0, Number(args.waitSec ?? 0)));
      if (waitSec > 0 && turnId) {
        await client.waitForTurn(threadId, turnId, waitSec * 1000);
      }
      return { data: client.getTurnSnapshot(threadId, turnId) };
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
      const wait = args.wait !== false;
      if (!wait || !turnId) {
        return { data: { started: true, threadId, turnId: turnId || null, raw: res } };
      }
      const timeoutMs = Math.min(600, Math.max(1, Number(args.timeoutSec ?? 180))) * 1000;
      await client.waitForTurn(threadId, turnId, timeoutMs);
      return { data: client.getTurnSnapshot(threadId, turnId) };
    }

    case "codex_manage_thread": {
      const { action, threadId } = args;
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
          return { data: { forked: true, thread: compactThread(res?.thread) } };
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
        return { data: { pendingApprovals: client.getPendingApprovals(args.threadId || null) } };
      }
      if (args.requestId === undefined || args.requestId === null) {
        throw new Error("requestId is required when action='respond'.");
      }
      const existing = client.pendingApprovals.get(String(args.requestId));
      if (!existing) {
        throw new Error(`No pending server request with id '${args.requestId}'.`);
      }

      const result = buildApprovalResult(existing, args);
      const responded = client.respondServerRequest(args.requestId, result);
      const waitSec = Math.min(300, Math.max(0, Number(args.waitSec ?? 0)));
      const tid = responded.params?.threadId;
      if (waitSec > 0 && tid) {
        const st = client._getThreadState(tid);
        const turnId = responded.params?.turnId || st.activeTurnId || st.lastTurnId;
        if (turnId) {
          await client.waitForTurn(tid, turnId, waitSec * 1000);
          return {
            data: {
              responded: { id: responded.id, method: responded.method, result },
              snapshot: client.getTurnSnapshot(tid, turnId),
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
