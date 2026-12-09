import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  connectUnixSocketTransport,
  connectProxyTransport,
  StdioJsonlTransport,
} from "./transport.mjs";

const execFileAsync = promisify(execFile);
const TERMINAL_TURN_STATUSES = new Set(["completed", "interrupted", "failed"]);

export function approvalThreadId(params) {
  return params?.threadId || params?.conversationId || null;
}

function disconnectedError() {
  return Object.assign(new Error("Connection to Codex app-server closed"), {
    code: "CODEX_BRIDGE_DISCONNECTED",
  });
}

export function resolveCodexHome() {
  return process.env.CODEX_HOME
    ? path.resolve(process.env.CODEX_HOME)
    : path.join(os.homedir(), ".codex");
}

export function resolveDefaultSocketPath() {
  if (process.env.CODEX_DAEMON_SOCKET) {
    return path.resolve(process.env.CODEX_DAEMON_SOCKET);
  }
  return path.join(resolveCodexHome(), "app-server-control", "app-server-control.sock");
}

export function resolveCodexBin() {
  if (process.env.CODEX_BIN && fs.existsSync(process.env.CODEX_BIN)) {
    return process.env.CODEX_BIN;
  }
  const home = os.homedir();
  const candidates = [
    path.join(home, "Library", "pnpm", "bin", "codex"),
    path.join(home, ".local", "bin", "codex"),
    path.join(home, ".npm-global", "bin", "codex"),
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "codex";
}

export function summarizeItem(item) {
  if (!item || typeof item !== "object") return null;
  return {
    ...summarizeItemContent(item),
    startedAtMs: item.startedAtMs ?? null,
    completedAtMs: item.completedAtMs ?? null,
  };
}

function summarizeItemContent(item) {
  switch (item.type) {
    case "agentMessage":
      return {
        type: "agentMessage",
        id: item.id || null,
        phase: item.phase || null,
        text: item.text || "",
      };
    case "userMessage": {
      const text = (item.content || [])
        .filter((c) => c && c.type === "text")
        .map((c) => c.text)
        .join("\n");
      const imageCount = (item.content || []).filter(
        (c) => c && (c.type === "localImage" || c.type === "image")
      ).length;
      return { type: "userMessage", id: item.id || null, text, imageCount };
    }
    case "commandExecution": {
      const output = typeof item.aggregatedOutput === "string" ? item.aggregatedOutput : "";
      const command = String(item.command ?? "").trim();
      const actionKind = item.commandActions?.[0]?.type ??
        (/^(?:rg|grep|ag|find|fd)\b/.test(command) ? "search" :
          /^(?:cat|sed|head|tail|less|ls|bat)\b/.test(command) ? "read" : "command");
      return {
        type: "commandExecution",
        id: item.id || null,
        command: item.command,
        cwd: item.cwd,
        status: item.status,
        exitCode: item.exitCode ?? null,
        durationMs: item.durationMs ?? null,
        actionKind,
        outputLines: output ? output.replace(/(?:\r\n|\r|\n)$/, "").split(/\r\n|\r|\n/).length : 0,
        outputPreview:
          typeof item.aggregatedOutput === "string"
            ? item.aggregatedOutput.slice(-1500)
            : null,
      };
    }
    case "collabAgentToolCall":
      return {
        type: item.type,
        id: item.id || null,
        tool: item.tool ?? null,
        status: item.status ?? null,
        agentName: item.agentName ?? null,
        prompt: item.prompt ?? null,
      };
    case "webSearch":
      return {
        type: item.type,
        id: item.id || null,
        tool: item.tool ?? null,
        status: item.status ?? null,
        query: item.query ?? null,
      };
    case "fileChange":
      return {
        type: "fileChange",
        id: item.id || null,
        status: item.status,
        changes: (item.changes || []).map((c) => ({
          path: c.path,
          kind: c.kind,
        })),
      };
    case "plan":
      return { type: "plan", id: item.id || null, text: item.text || "" };
    case "reasoning":
      return {
        type: "reasoning",
        id: item.id || null,
        summary: Array.isArray(item.summary) ? item.summary : [],
      };
    case "mcpToolCall":
      return {
        type: "mcpToolCall",
        id: item.id || null,
        durationMs: item.durationMs ?? null,
        server: item.server,
        tool: item.tool,
        status: item.status,
      };
    default:
      return { type: item.type || "unknown", id: item.id || null };
  }
}

export function compactTurnItem(item) {
  if (!item || typeof item !== "object") return null;
  const firstLine = (s, max = 140) => {
    const line = String(s || "").split(/\r?\n/, 1)[0].trim();
    return line.length > max ? `${line.slice(0, max - 1)}…` : line;
  };
  switch (item.type) {
    case "commandExecution":
      return {
        type: "commandExecution",
        command: firstLine(item.command, 140),
        status: item.status,
        exitCode: item.exitCode ?? null,
      };
    case "fileChange":
      return {
        type: "fileChange",
        status: item.status,
        files: (item.changes || []).map((c) => c.path).filter(Boolean),
      };
    case "mcpToolCall":
      return {
        type: "mcpToolCall",
        server: item.server,
        tool: item.tool,
        status: item.status,
      };
    case "plan":
      return {
        type: "plan",
        text: typeof item.text === "string" ? item.text.slice(0, 600) : "",
      };
    default:
      return null;
  }
}

function formatActivityLine(evt) {
  if (!evt || typeof evt !== "object") return null;
  const clip = (s, max = 110) => {
    const line = String(s || "").split(/\r?\n/, 1)[0].trim();
    return line.length > max ? `${line.slice(0, max - 1)}…` : line;
  };
  switch (evt.type) {
    case "item/started":
      return evt.itemType === "commandExecution" && evt.command
        ? `Running: ${clip(evt.command)}`
        : `Started ${evt.itemType || "item"}`;
    case "item/completed":
      return `Completed ${evt.itemType || "item"}`;
    case "turn/started":
      return "Turn started";
    case "turn/completed":
      return `Turn ${evt.status || "completed"}`;
    case "approval_requested":
      return `Approval requested: ${evt.method || "request"}`;
    case "approval_responded":
      return `Approval responded: ${evt.method || "request"}`;
    case "error":
      return `Error: ${clip(typeof evt.error === "string" ? evt.error : evt.error?.message || "unknown")}`;
    default:
      return evt.type ? String(evt.type) : null;
  }
}

export function compactThread(t) {
  if (!t || typeof t !== "object") return t;
  const parentFromSource =
    t.source?.subAgent?.thread_spawn?.parent_thread_id ||
    t.source?.subAgent?.threadSpawn?.parentThreadId ||
    null;
  return {
    id: t.id,
    name: t.name || null,
    preview: typeof t.preview === "string" ? t.preview.slice(0, 240) : null,
    cwd: t.cwd || null,
    model: t.model || null,
    modelProvider: t.modelProvider || null,
    reasoningEffort: t.reasoningEffort || null,
    status: t.status || null,
    parentThreadId: t.parentThreadId || parentFromSource || null,
    forkedFromId: t.forkedFromId || null,
    archived: Boolean(t.archived),
    ephemeral: Boolean(t.ephemeral),
    createdAt: t.createdAt ?? null,
    updatedAt: t.updatedAt ?? null,
  };
}

/**
 * Resilient dual-mode Codex App-Server client.
 *
 * Modes:
 * - "daemon" (default): connects to shared local Codex daemon Unix socket
 *   (or `codex app-server proxy` on Windows / when `transport: "proxy"`).
 *   Automatically runs `codex app-server daemon start` if the socket is missing.
 * - "stdio": spawns an isolated `codex app-server --listen stdio://` child process.
 */
export class CodexAppServerClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.mode = options.mode || process.env.CODEX_BRIDGE_MODE || "daemon";
    this.transportPreference =
      options.transport ||
      process.env.CODEX_BRIDGE_TRANSPORT ||
      (process.platform === "win32" ? "proxy" : "unix");
    this.socketPath = options.socketPath || resolveDefaultSocketPath();
    this.codexBin = options.codexBin || resolveCodexBin();
    this.stdioArgs = options.stdioArgs || ["app-server", "--listen", "stdio://"];
    this.requestTimeoutMs = Number(
      options.requestTimeoutMs || process.env.CODEX_REQUEST_TIMEOUT_MS || 30000
    );

    this.transport = null;
    this.connectPromise = null;
    this.initialized = false;
    this.serverInfo = null;
    this.activeMode = null;

    this.enableRawRpc = options.enableRawRpc ?? process.env.CODEX_BRIDGE_ENABLE_RAW_RPC === "1";
    this.dataDir = options.dataDir !== undefined
      ? options.dataDir
      : (process.env.CODEX_BRIDGE_DATA_DIR || null);
    this._telemetryDirReady = false;
    this.connectionEpoch = 0;
    this._consecutiveTimeouts = 0;
    this.approvalIdEpochs = new Map(); // remember reused IDs so stale unversioned replies cannot apply
    this.nextId = 1;
    this.pendingRpc = new Map(); // id -> { resolve, reject, timer }
    this.pendingApprovals = new Map(); // String(id) -> { id, method, params, receivedAt, epoch }
    this.threads = new Map(); // threadId -> live state
    this.waiters = new Set(); // { snapshot, resolve, timer }
    this.operationLedger = new Map(); // operationId -> receipt
  }

  _childEnv() {
    const binDir = path.dirname(this.codexBin);
    const curPath = process.env.PATH || "/usr/local/bin:/usr/bin:/bin";
    return {
      ...process.env,
      PATH: binDir && binDir !== "." ? `${binDir}:${curPath}` : curPath,
    };
  }

  recordOperation(type, payload) {
    const id = `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const entry = {
      operationId: id,
      type,
      at: new Date().toISOString(),
      ...payload,
    };
    this.operationLedger.set(id, entry);
    if (this.operationLedger.size > 200) {
      const oldest = this.operationLedger.keys().next().value;
      this.operationLedger.delete(oldest);
    }
    return entry;
  }

  getOperation(operationId) {
    return this.operationLedger.get(operationId) || null;
  }

  _getThreadState(threadId) {
    let st = this.threads.get(threadId);
    if (!st) {
      st = {
        threadId,
        activeTurnId: null,
        lastTurnId: null,
        status: "idle",
        turns: new Map(), // turnId -> { status, error }
        agentTextByTurn: new Map(),
        itemsByTurn: new Map(),
        diffByTurn: new Map(),
        planByTurn: new Map(),
        telemetryLogByTurn: new Map(),
        tokenUsage: null,
        recentEvents: [],
        updatedAt: Date.now(),
      };
      this.threads.set(threadId, st);
    }
    return st;
  }

  _archiveTelemetry(threadId, turnId, record) {
    if (!this.dataDir || !threadId) return null;
    try {
      const telemetryDir = path.join(this.dataDir, "telemetry");
      if (!this._telemetryDirReady) {
        fs.mkdirSync(telemetryDir, { recursive: true });
        this._telemetryDirReady = true;
      }
      const safe = (val, fallback) =>
        String(val || fallback).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
      const effectiveTurn = turnId || "general";
      const filePath = path.join(
        telemetryDir,
        `${safe(threadId, "thread")}-${safe(effectiveTurn, "general")}.jsonl`
      );
      fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, "utf8");
      if (turnId) {
        this._getThreadState(threadId).telemetryLogByTurn.set(turnId, filePath);
      }
      return filePath;
    } catch {
      return null;
    }
  }

  _pushEvent(threadId, event) {
    if (!threadId) return;
    const st = this._getThreadState(threadId);
    st.updatedAt = Date.now();
    const record = { at: new Date().toISOString(), ...event };
    st.recentEvents.push(record);
    if (st.recentEvents.length > 80) {
      st.recentEvents.splice(0, st.recentEvents.length - 80);
    }
    this._archiveTelemetry(threadId, event.turnId || st.activeTurnId || st.lastTurnId, record);
    this.emit("threadEvent", { threadId, event: record });
  }

  _notifyWaiters() {
    for (const w of Array.from(this.waiters)) {
      try {
        const snapshot = w.snapshot();
        if (snapshot.status !== "inProgress") {
          clearTimeout(w.timer);
          this.waiters.delete(w);
          w.resolve(snapshot);
        }
      } catch {
        // Do not let an invalid snapshot prevent other waiters from waking.
      }
    }
  }

  async ensureDaemonRunning() {
    if (this.mode !== "daemon") return { skipped: true };
    if (fs.existsSync(this.socketPath)) {
      return { alreadyPresent: true, socketPath: this.socketPath };
    }
    const { stdout } = await execFileAsync(
      this.codexBin,
      ["app-server", "daemon", "start"],
      { env: this._childEnv(), timeout: 30000 }
    );
    return { started: true, output: stdout.trim() };
  }

  async getDaemonVersion() {
    if (this.mode !== "daemon") {
      return { mode: "stdio" };
    }
    try {
      const { stdout } = await execFileAsync(
        this.codexBin,
        ["app-server", "daemon", "version"],
        { env: this._childEnv(), timeout: 10000 }
      );
      return JSON.parse(stdout.trim());
    } catch (err) {
      return { error: err.message };
    }
  }

  async ensureConnected({ autoStart = true } = {}) {
    if (this.transport && this.transport.connected && this.initialized) {
      return;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = (async () => {
      try {
        if (this.mode === "stdio") {
          await this._openStdioAndHandshake();
          return;
        }
        try {
          await this._openDaemonAndHandshake();
        } catch (err) {
          if (!autoStart) throw err;
          try {
            await this.ensureDaemonRunning();
            await this._openDaemonAndHandshake();
          } catch (daemonErr) {
            // Optional fallback to stdio if explicitly enabled
            if (process.env.CODEX_BRIDGE_STDIO_FALLBACK === "1") {
              process.stderr.write(
                `[codex-bridge] daemon failed (${daemonErr.message}); falling back to stdio\n`
              );
              await this._openStdioAndHandshake();
              return;
            }
            throw daemonErr;
          }
        }
      } finally {
        this.connectPromise = null;
      }
    })();

    return this.connectPromise;
  }

  async _openDaemonAndHandshake() {
    this._resetTransport();
    const transport =
      this.transportPreference === "proxy"
        ? await connectProxyTransport(
            {
              codexBin: this.codexBin,
              socketPath: this.socketPath,
              env: this._childEnv(),
            },
            10000
          )
        : await connectUnixSocketTransport(this.socketPath, 10000);

    this.activeMode = `daemon:${this.transportPreference}`;
    await this._attachAndInitialize(transport);
  }

  async _openStdioAndHandshake() {
    this._resetTransport();
    const transport = new StdioJsonlTransport({
      codexBin: this.codexBin,
      args: this.stdioArgs,
      env: this._childEnv(),
    });
    await transport.connect();
    this.activeMode = "stdio";
    await this._attachAndInitialize(transport);
  }

  _invalidateConnection() {
    this.connectionEpoch++;
    this._consecutiveTimeouts = 0;
    this.initialized = false;
    this.pendingApprovals.clear();
    for (const p of this.pendingRpc.values()) {
      clearTimeout(p.timer);
      p.reject(disconnectedError());
    }
    this.pendingRpc.clear();
    for (const st of this.threads.values()) {
      if (st.activeTurnId) {
        st.activeTurnId = null;
        st.status = "disconnected";
      }
      for (const turn of st.turns.values()) {
        if (turn.status === "inProgress") turn.status = "disconnected";
      }
    }
    this._notifyWaiters();
  }

  _resetTransport() {
    const transport = this.transport;
    this.transport = null;
    this._invalidateConnection();
    transport?.close();
  }

  async _attachAndInitialize(transport) {
    this.transport = transport;
    transport.on("message", (raw) => {
      if (this.transport === transport) this._handleWireMessage(raw);
    });
    transport.on("error", (err) => {
      if (this.transport === transport) {
        process.stderr.write(`[codex-bridge] transport error: ${err.message}\n`);
      }
    });
    transport.once("close", () => {
      if (this.transport !== transport) return;
      this.transport = null;
      this._invalidateConnection();
    });

    try {
      const initRes = await this._rawRequest(
        "initialize",
        {
          clientInfo: {
            name: "antigravity-codex-bridge",
            title: "Antigravity Codex Bridge",
            version: "1.0.0",
          },
          capabilities: {
            experimentalApi: true,
            requestAttestation: false,
          },
        },
        15000
      );
      if (this.transport !== transport || !transport.connected) throw disconnectedError();
      this.serverInfo = initRes;
      this._rawNotify("initialized", {});
      this.initialized = true;
    } catch (err) {
      if (this.transport === transport) this._resetTransport();
      throw err;
    }
  }

  _rawNotify(method, params) {
    if (!this.transport || !this.transport.connected) {
      throw new Error("Not connected to Codex app-server");
    }
    this.transport.send(JSON.stringify({ method, params }));
  }

  _rawRequest(method, params, timeoutMs = this.requestTimeoutMs) {
    if (!this.transport || !this.transport.connected) {
      return Promise.reject(disconnectedError());
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpc.delete(id);
        this._consecutiveTimeouts += 1;
        const err = Object.assign(
          new Error(`Codex RPC '${method}' timed out after ${timeoutMs}ms`),
          { code: "CODEX_RPC_TIMEOUT" }
        );
        if (method === "initialize" || this._consecutiveTimeouts >= 2) {
          process.stderr.write(
            `[codex-bridge] resetting transport after ${this._consecutiveTimeouts} consecutive RPC timeout(s) (${method})\n`
          );
          this._resetTransport();
        }
        reject(err);
      }, timeoutMs);

      this.pendingRpc.set(id, { resolve, reject, timer });
      try {
        const msg =
          params === undefined ? { method, id } : { method, id, params };
        this.transport.send(JSON.stringify(msg));
      } catch (err) {
        clearTimeout(timer);
        this.pendingRpc.delete(id);
        reject(err);
      }
    });
  }

  async request(method, params, timeoutMs = this.requestTimeoutMs) {
    await this.ensureConnected();
    return this._rawRequest(method, params, timeoutMs);
  }

  respondServerRequest(requestId, result, epoch) {
    const key = String(requestId);
    const entry = this.pendingApprovals.get(key);
    if (!entry || entry.epoch !== this.connectionEpoch || (epoch !== undefined && epoch !== entry.epoch)) {
      throw new Error(
        `No current pending server request with id '${key}' for this connection. Call codex_respond_approval with action="list" to inspect pending requests.`
      );
    }
    if (entry.requiresEpoch && epoch === undefined) {
      throw new Error(`Request ID '${key}' was reused after reconnecting. List pending requests and provide its current epoch.`);
    }
    if (!this.initialized || !this.transport?.connected) throw disconnectedError();
    this.transport.send(JSON.stringify({ id: entry.id, result }));
    this.pendingApprovals.delete(key);
    const tid = approvalThreadId(entry.params);
    if (tid) {
      this._pushEvent(tid, {
        type: "approval_responded",
        requestId: entry.id,
        method: entry.method,
      });
    }
    this._notifyWaiters();
    return entry;
  }

  getPendingApprovals(threadId = null) {
    const list = [];
    for (const entry of this.pendingApprovals.values()) {
      if (entry.epoch !== this.connectionEpoch) continue;
      const tid = approvalThreadId(entry.params);
      if (threadId && tid && tid !== threadId) {
        continue;
      }
      list.push(entry);
    }
    return list;
  }

  _handleWireMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : raw.toString("utf8"));
    } catch {
      return;
    }
    this._consecutiveTimeouts = 0;

    // 1. Response to client RPC
    if (msg.id !== undefined && !msg.method) {
      const pending = this.pendingRpc.get(msg.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRpc.delete(msg.id);
        if (msg.error) {
          const e = new Error(
            `Codex RPC error (${msg.error.code}): ${msg.error.message}`
          );
          e.code = msg.error.code;
          e.data = msg.error.data;
          pending.reject(e);
        } else {
          pending.resolve(msg.result);
        }
      }
      return;
    }

    // 2. Server-initiated request (approvals / user input / permissions)
    if (msg.id !== undefined && msg.method) {
      const key = String(msg.id);
      const firstEpoch = this.approvalIdEpochs.get(key);
      if (firstEpoch === undefined) this.approvalIdEpochs.set(key, this.connectionEpoch);
      const entry = {
        id: msg.id,
        method: msg.method,
        params: msg.params || {},
        receivedAt: new Date().toISOString(),
        epoch: this.connectionEpoch,
        ...(firstEpoch !== undefined && firstEpoch !== this.connectionEpoch && { requiresEpoch: true }),
      };
      this.pendingApprovals.set(key, entry);
      const tid = approvalThreadId(msg.params);
      if (tid) {
        this._pushEvent(tid, {
          type: "approval_requested",
          requestId: msg.id,
          method: msg.method,
        });
      }
      this.emit("approvalRequested", entry);
      this._notifyWaiters();
      return;
    }

    // 3. Server notification
    if (msg.method) {
      this._handleNotification(msg.method, msg.params || {});
    }
  }

  _handleNotification(method, params) {
    const threadId = params.threadId || params.thread?.id;

    switch (method) {
      case "serverRequest/resolved": {
        if (params.requestId !== undefined) {
          this.pendingApprovals.delete(String(params.requestId));
        }
        this._notifyWaiters();
        break;
      }

      case "thread/status/changed": {
        if (threadId) {
          const st = this._getThreadState(threadId);
          st.status = params.status?.type || String(params.status || "unknown");
          this._pushEvent(threadId, { type: method, status: params.status });
          this._notifyWaiters();
        }
        break;
      }

      case "thread/tokenUsage/updated": {
        if (threadId && params.tokenUsage) {
          const st = this._getThreadState(threadId);
          st.tokenUsage = params.tokenUsage;
          st.updatedAt = Date.now();
        }
        break;
      }

      case "turn/started": {
        if (threadId && params.turn?.id) {
          this.recordTurn(threadId, params.turn, { fromNotification: true });
          this._pushEvent(threadId, { type: method, turnId: params.turn.id });
          this._notifyWaiters();
        }
        break;
      }

      case "turn/completed": {
        if (threadId && params.turn?.id) {
          const turnId = params.turn.id;
          this.recordTurn(threadId, {
            ...params.turn,
            status: params.turn.status || "completed",
          }, { fromNotification: true });
          this._pushEvent(threadId, {
            type: method,
            turnId,
            status: params.turn.status,
            error: params.turn.error || null,
          });
          this._notifyWaiters();
        }
        break;
      }

      case "item/agentMessage/delta": {
        if (threadId && params.turnId && typeof params.delta === "string") {
          const st = this._getThreadState(threadId);
          const prev = st.agentTextByTurn.get(params.turnId) || "";
          st.agentTextByTurn.set(params.turnId, prev + params.delta);
          st.updatedAt = Date.now();
          this.emit("progress", {
            threadId,
            turnId: params.turnId,
            kind: "agentMessage",
          });
        }
        break;
      }

      case "item/started": {
        if (threadId && params.turnId && params.item) {
          this._pushEvent(threadId, {
            type: method,
            turnId: params.turnId,
            itemType: params.item.type,
            command: params.item.command || undefined,
          });
          this.emit("progress", {
            threadId,
            turnId: params.turnId,
            kind: params.item.type,
            message:
              params.item.type === "commandExecution"
                ? `Running: ${params.item.command || "command"}`
                : `Started ${params.item.type}`,
          });
        }
        break;
      }

      case "item/completed": {
        if (threadId && params.turnId && params.item) {
          const st = this._getThreadState(threadId);
          const arr = st.itemsByTurn.get(params.turnId) || [];
          const summary = summarizeItem(params.item);
          if (summary) {
            const idx = arr.findIndex((x) => x.id && x.id === summary.id);
            if (idx >= 0) arr[idx] = summary;
            else arr.push(summary);
            st.itemsByTurn.set(params.turnId, arr);
            if (summary.type === "agentMessage" && summary.text) {
              const allAgent = arr
                .filter((x) => x.type === "agentMessage" && x.text)
                .map((x) => x.text)
                .join("\n\n");
              if (allAgent) st.agentTextByTurn.set(params.turnId, allAgent);
            }
          }
          this._pushEvent(threadId, {
            type: method,
            turnId: params.turnId,
            itemType: params.item.type,
            ...(summary ? { item: summary } : {}),
          });
        }
        break;
      }

      case "turn/diff/updated": {
        if (threadId && params.turnId && typeof params.diff === "string") {
          const st = this._getThreadState(threadId);
          st.diffByTurn.set(params.turnId, params.diff);
          st.updatedAt = Date.now();
          this._archiveTelemetry(threadId, params.turnId, {
            at: new Date().toISOString(),
            type: method,
            turnId: params.turnId,
            diff: params.diff,
          });
        }
        break;
      }

      case "turn/plan/updated": {
        if (threadId && params.turnId) {
          const st = this._getThreadState(threadId);
          st.planByTurn.set(params.turnId, params.plan || params);
          st.updatedAt = Date.now();
        }
        break;
      }

      case "error": {
        if (threadId) {
          const st = this._getThreadState(threadId);
          const turnId = params.turnId || st.activeTurnId;
          const turn = st.turns.get(turnId);
          if (turn && turn.status === "inProgress") turn.error = params.error || params;
          this._pushEvent(threadId, { type: method, error: params.error || params });
          this._notifyWaiters();
        }
        break;
      }

      default:
        break;
    }
  }

  recordTurn(threadId, turn, { fromNotification = false } = {}) {
    if (!turn?.id) return;
    const st = this._getThreadState(threadId);
    const prior = st.turns.get(turn.id);
    const status = turn.status || "inProgress";
    // Notifications may precede the RPC response. Never replace a terminal
    // state with a start event, or a completion notification with a reply.
    if (TERMINAL_TURN_STATUSES.has(prior?.status) &&
        (!fromNotification || !TERMINAL_TURN_STATUSES.has(status))) return;
    if (prior && status === "inProgress" && !fromNotification) return;

    const effectiveStatus = status === "inProgress" && !this.transport?.connected
      ? "disconnected"
      : status;
    st.turns.set(turn.id, {
      status: effectiveStatus,
      error: turn.error ?? (effectiveStatus === "completed" ? null : prior?.error ?? null),
    });
    if (TERMINAL_TURN_STATUSES.has(effectiveStatus) && Array.isArray(turn.items) && turn.items.length) {
      const summaries = turn.items.map(summarizeItem).filter(Boolean);
      st.itemsByTurn.set(turn.id, summaries);
      const text = summaries.filter((item) => item.type === "agentMessage" && item.text)
        .map((item) => item.text).join("\n\n");
      if (text) st.agentTextByTurn.set(turn.id, text);
    }
    if (effectiveStatus === "inProgress") {
      st.activeTurnId = turn.id;
      st.lastTurnId = turn.id;
      st.status = "active";
    } else if (st.activeTurnId === turn.id ||
               (!st.activeTurnId && (!prior || st.lastTurnId === turn.id))) {
      st.activeTurnId = null;
      st.lastTurnId = turn.id;
      st.status = effectiveStatus === "disconnected" ? "disconnected" : "idle";
    }
    if (!fromNotification) this._notifyWaiters();
  }

  waitForTurn(threadId, turnId, timeoutMs = 120000, { verbose = false } = {}) {
    const snapshot = () => this.getTurnSnapshot(threadId, turnId, { verbose });
    const initial = snapshot();
    if (initial.status !== "inProgress" || timeoutMs <= 0) {
      return Promise.resolve(initial);
    }

    return new Promise((resolve) => {
      const entry = { snapshot, resolve, timer: null };
      entry.timer = setTimeout(() => {
        this.waiters.delete(entry);
        const current = snapshot();
        // A timeout is local to this call; the underlying turn is still live.
        if (current.status === "inProgress") {
          const withTimeout = { ...current, status: "timeout" };
          if (!verbose && !withTimeout.recentActivity) {
            const st = this.threads.get(threadId);
            const lines = (st ? st.recentEvents : [])
              .filter((e) => !turnId || !e.turnId || e.turnId === turnId)
              .map(formatActivityLine)
              .filter(Boolean)
              .slice(-5);
            if (lines.length > 0) withTimeout.recentActivity = lines;
          }
          resolve(withTimeout);
        } else {
          resolve(current);
        }
      }, timeoutMs);
      this.waiters.add(entry);
    });
  }

  getContextWarning(threadId) {
    const st = this.threads.get(threadId);
    const tu = st?.tokenUsage;
    if (!tu || !tu.modelContextWindow) return null;
    const used =
      tu.last?.totalTokens ??
      tu.total?.totalTokens ??
      (tu.last?.inputTokens || 0) + (tu.last?.outputTokens || 0);
    if (!used || !tu.modelContextWindow) return null;
    const pct = Math.round((used / tu.modelContextWindow) * 100);
    return {
      usedTokens: used,
      contextWindow: tu.modelContextWindow,
      utilizationPct: pct,
      warning: pct >= 80 ? "CONTEXT_WARNING: >=80% context window used; consider compacting or forking this thread." : null,
    };
  }

  getTurnSnapshot(threadId, turnId = null, { verbose = false } = {}) {
    const st = this.threads.get(threadId);
    const effectiveTurnId = turnId || st?.activeTurnId || st?.lastTurnId || null;
    const turn = st?.turns.get(effectiveTurnId);
    const approvals = this.getPendingApprovals(threadId).filter(
      (entry) => !effectiveTurnId || !entry.params?.turnId || entry.params.turnId === effectiveTurnId
    );

    let status;
    if (TERMINAL_TURN_STATUSES.has(turn?.status)) {
      status = turn.status;
    } else if (!this.transport?.connected || turn?.status === "disconnected") {
      status = "disconnected";
    } else if (approvals.length > 0) {
      status = "waiting_approval";
    } else {
      status = turn?.status ?? (effectiveTurnId ? "inProgress" : st?.status || "unknown");
    }

    const text = effectiveTurnId
      ? st?.agentTextByTurn.get(effectiveTurnId) || ""
      : "";
    const items = effectiveTurnId
      ? st?.itemsByTurn.get(effectiveTurnId) || []
      : [];
    const diff = effectiveTurnId
      ? st?.diffByTurn.get(effectiveTurnId) || null
      : null;
    const plan = effectiveTurnId
      ? st?.planByTurn.get(effectiveTurnId) || null
      : null;
    const telemetryLogPath = effectiveTurnId
      ? st?.telemetryLogByTurn.get(effectiveTurnId) || null
      : null;

    if (verbose) {
      return {
        threadId,
        turnId: effectiveTurnId,
        status,
        error: turn?.error ?? null,
        assistantText: text,
        items,
        plan,
        diff: diff ? diff.slice(0, 14000) : null,
        contextUsage: this.getContextWarning(threadId),
        pendingApprovals: approvals,
        recentEvents: st ? st.recentEvents.slice(-15) : [],
        ...(telemetryLogPath ? { telemetryLogPath } : {}),
      };
    }

    const itemSummary = items.map(compactTurnItem).filter(Boolean);
    const recentActivity =
      status === "inProgress" || status === "timeout" || status === "failed"
        ? (st ? st.recentEvents : [])
            .filter((e) => !effectiveTurnId || !e.turnId || e.turnId === effectiveTurnId)
            .map(formatActivityLine)
            .filter(Boolean)
            .slice(-5)
        : [];

    return {
      threadId,
      turnId: effectiveTurnId,
      status,
      error: turn?.error ?? null,
      assistantText: text,
      ...(plan ? { plan } : {}),
      ...(itemSummary.length > 0 ? { itemSummary } : {}),
      ...(diff ? {
        diff: diff.slice(0, 3000),
        ...(diff.length > 3000 ? { diffTruncated: true } : {}),
      } : {}),
      contextUsage: this.getContextWarning(threadId),
      pendingApprovals: approvals,
      ...(recentActivity.length > 0 ? { recentActivity } : {}),
      ...(telemetryLogPath ? { telemetryLogPath } : {}),
    };
  }

  close() {
    this._resetTransport();
  }
}
