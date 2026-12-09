import net from "node:net";
import crypto from "node:crypto";
import fs from "node:fs";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function encodeServerTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/**
 * In-process Mock Codex App-Server over a Unix domain socket speaking RFC 6455 WebSocket + JSON-RPC.
 */
export class MockCodexAppServer {
  constructor(socketPath) {
    this.socketPath = socketPath;
    this.server = null;
    this.sockets = new Set();
    this.threads = new Map();
    this.loaded = new Set();
    this.config = {
      model: "gpt-6.1-sol",
      model_reasoning_effort: "high",
    };
    this.pendingServerRequests = new Map();
    this.nextServerReqId = 9000;
    this.turnCounter = 1;
    this.threadCounter = 1;
    this.requireApprovalForPrompt = null;
    this.activeTurns = new Map(); // threadId -> { turnId, socket }
  }

  async start() {
    if (fs.existsSync(this.socketPath)) {
      fs.unlinkSync(this.socketPath);
    }

    this.server = net.createServer((socket) => this._handleSocket(socket));
    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(this.socketPath, resolve);
    });
  }

  async stop() {
    for (const s of this.sockets) {
      s.destroy();
    }
    this.sockets.clear();
    if (this.server) {
      await new Promise((resolve) => this.server.close(resolve));
      this.server = null;
    }
    if (fs.existsSync(this.socketPath)) {
      try {
        fs.unlinkSync(this.socketPath);
      } catch {}
    }
  }

  _send(socket, obj) {
    if (!socket.destroyed) {
      socket.write(encodeServerTextFrame(JSON.stringify(obj)));
    }
  }

  _handleSocket(socket) {
    this.sockets.add(socket);
    socket.on("close", () => this.sockets.delete(socket));

    let handshakeDone = false;
    let buf = Buffer.alloc(0);

    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!handshakeDone) {
        const end = buf.indexOf("\r\n\r\n");
        if (end === -1) return;
        const header = buf.subarray(0, end).toString("utf8");
        buf = buf.subarray(end + 4);
        const match = header.match(/Sec-WebSocket-Key:\s*([^\r\n]+)/i);
        const key = match ? match[1].trim() : "";
        const accept = crypto
          .createHash("sha1")
          .update(key + WS_GUID)
          .digest("base64");
        socket.write(
          [
            "HTTP/1.1 101 Switching Protocols",
            "Upgrade: websocket",
            "Connection: Upgrade",
            `Sec-WebSocket-Accept: ${accept}`,
            "",
            "",
          ].join("\r\n")
        );
        handshakeDone = true;
      }

      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskLen = masked ? 4 : 0;
        if (buf.length < offset + maskLen + len) return;

        let payload = buf.subarray(offset + maskLen, offset + maskLen + len);
        if (masked) {
          const mask = buf.subarray(offset, offset + 4);
          const out = Buffer.allocUnsafe(len);
          for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
          payload = out;
        }
        buf = buf.subarray(offset + maskLen + len);

        if (opcode === 0x8) {
          socket.end();
          return;
        }
        if (opcode === 0x1) {
          const msg = JSON.parse(payload.toString("utf8"));
          this._handleRpc(socket, msg);
        }
      }
    });
  }

  _handleRpc(socket, msg) {
    // Response to server-initiated request (approval)
    if (msg.id !== undefined && !msg.method) {
      const resolver = this.pendingServerRequests.get(String(msg.id));
      if (resolver) {
        this.pendingServerRequests.delete(String(msg.id));
        resolver(msg.result);
      }
      return;
    }

    const { id, method, params = {} } = msg;
    if (method === "initialized") return;

    const reply = (result) => this._send(socket, { id, result });
    const fail = (code, message) => this._send(socket, { id, error: { code, message } });

    switch (method) {
      case "initialize":
        return reply({
          userAgent: "mock-codex-app-server/0.166.0",
          serverInfo: { name: "mock-codex", version: "0.166.0" },
        });

      case "account/read":
        return reply({
          account: { type: "chatgpt", email: "dev@example.com", planType: "plus" },
          requiresOpenaiAuth: false,
        });

      case "account/rateLimits/read":
        return reply({
          ordinaryUsageAllowed: true,
          rateLimits: {
            planType: "plus",
            primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1800000000 },
            secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: 1800500000 },
          },
        });

      case "config/read":
        return reply({ config: { ...this.config }, origins: {}, layers: null });

      case "config/batchWrite": {
        for (const edit of params.edits || []) {
          this.config[edit.keyPath] = edit.value;
        }
        return reply({ ok: true, config: { ...this.config } });
      }

      case "model/list":
        return reply({
          data: [
            {
              id: "gpt-6.1-sol",
              model: "gpt-6.1-sol",
              displayName: "GPT-6.1 Sol",
              description: "Mock default model",
              isDefault: true,
              defaultReasoningEffort: "high",
              supportedReasoningEfforts: [
                { reasoningEffort: "low" },
                { reasoningEffort: "medium" },
                { reasoningEffort: "high" },
              ],
            },
          ],
          nextCursor: null,
        });

      case "thread/start": {
        if (this.failThreadStart) return fail(-32000, "Mock thread start failure");
        const tid = `thr_${this.threadCounter++}`;
        const thread = {
          id: tid,
          sessionId: `sess_${tid}`,
          name: null,
          preview: "",
          cwd: params.cwd || "/tmp",
          model: params.model || this.config.model,
          modelProvider: "openai",
          status: { type: "idle" },
          parentThreadId: null,
          forkedFromId: null,
          archived: false,
          ephemeral: Boolean(params.ephemeral),
          turns: [],
        };
        this.threads.set(tid, thread);
        this.loaded.add(tid);
        return reply({
          thread,
          model: thread.model,
          cwd: thread.cwd,
          sandbox: params.sandbox || "workspace-write",
          approvalPolicy: params.approvalPolicy || "on-request",
        });
      }

      case "thread/name/set": {
        if (this.failThreadName) return fail(-32000, "Mock thread name failure");
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        t.name = params.name;
        return reply({});
      }

      case "thread/resume": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        this.loaded.add(t.id);
        return reply({
          thread: params.excludeTurns ? { ...t, turns: [] } : t,
          model: t.model,
          cwd: t.cwd,
        });
      }

      case "thread/list": {
        let items = Array.from(this.threads.values());
        if (params.archived === true) items = items.filter((t) => t.archived);
        else items = items.filter((t) => !t.archived);
        if (params.cwd) items = items.filter((t) => t.cwd === params.cwd);
        if (params.searchTerm) {
          const s = params.searchTerm.toLowerCase();
          items = items.filter((t) => (t.name || t.preview || "").toLowerCase().includes(s));
        }
        return reply({ data: items.map((t) => ({ ...t, turns: [] })), nextCursor: null });
      }

      case "thread/loaded/list":
        return reply({ data: Array.from(this.loaded), nextCursor: null });

      case "thread/read": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        return reply({
          thread: params.includeTurns ? t : { ...t, turns: [] },
        });
      }

      case "thread/turns/list": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        const desc = params.sortDirection !== "asc";
        const ordered = desc ? [...t.turns].reverse() : [...t.turns];
        const offset = params.cursor ? Number(params.cursor) : 0;
        const limit = params.limit ? Math.max(1, Number(params.limit)) : ordered.length;
        const slice = ordered.slice(offset, offset + limit);
        const nextOffset = offset + slice.length;
        const nextCursor = nextOffset < ordered.length ? String(nextOffset) : null;
        const view = params.itemsView || "summary";
        const data = slice.map((turn) => {
          const allItems = Array.isArray(turn.items) ? turn.items : [];
          let items = allItems;
          if (view === "summary") {
            const userMsgs = allItems.filter((it) => it?.type === "userMessage");
            const finalAns =
              allItems.findLast((it) => it?.type === "agentMessage" && it.phase === "final_answer") ??
              allItems.findLast((it) => it?.type === "agentMessage" && !it.phase);
            items = [...userMsgs, ...(finalAns ? [finalAns] : [])];
          }
          return { ...turn, itemsView: view, items };
        });
        return reply({ data, nextCursor, backwardsCursor: null });
      }

      case "thread/items/list": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        const targetTurns = params.turnId
          ? t.turns.filter((turn) => turn.id === params.turnId)
          : t.turns;
        const entries = targetTurns.flatMap((turn) =>
          (turn.items || []).map((item) => ({
            turnId: turn.id,
            item,
            startedAtMs: item.startedAtMs ?? null,
            completedAtMs: item.completedAtMs ?? null,
          }))
        );
        const offset = params.cursor ? Number(params.cursor) : 0;
        const limit = params.limit ? Math.max(1, Number(params.limit)) : entries.length;
        const slice = entries.slice(offset, offset + limit);
        const nextOffset = offset + slice.length;
        const nextCursor = nextOffset < entries.length ? String(nextOffset) : null;
        return reply({ data: slice, nextCursor, backwardsCursor: null });
      }

      case "thread/fork": {
        const orig = this.threads.get(params.threadId);
        if (!orig) return fail(-32004, "Thread not found");
        const tid = `thr_${this.threadCounter++}`;
        const forked = {
          ...orig,
          id: tid,
          forkedFromId: orig.id,
          parentThreadId: orig.id,
          turns: [...orig.turns],
        };
        this.threads.set(tid, forked);
        this.loaded.add(tid);
        return reply({ thread: forked });
      }

      case "thread/compact/start":
        return reply({ started: true });

      case "thread/archive": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        t.archived = true;
        return reply({});
      }

      case "thread/unarchive": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        t.archived = false;
        return reply({});
      }

      case "thread/revert":
        return reply({ reverted: true });

      case "thread/delete": {
        this.threads.delete(params.threadId);
        this.loaded.delete(params.threadId);
        return reply({});
      }

      case "turn/start": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        const turnId = `turn_${this.turnCounter++}`;
        const text = (params.input || [])
          .filter((i) => i.type === "text")
          .map((i) => i.text)
          .join("\n");
        if (!t.preview) t.preview = text;

        const turn = {
          id: turnId,
          status: "inProgress",
          items: [{ type: "userMessage", id: `u_${turnId}`, content: params.input || [] }],
          error: null,
        };
        t.turns.push(turn);
        this.activeTurns.set(t.id, { turnId, socket, turn, steered: [] });

        if (text === "__COMPLETE_BEFORE_RESPONSE__" || text === "__FAIL_BEFORE_RESPONSE__") {
          const success = text === "__COMPLETE_BEFORE_RESPONSE__";
          turn.status = success ? "completed" : "failed";
          if (success) {
            turn.items.push({ type: "agentMessage", id: `a_${turnId}`, text: "Already complete" });
          } else {
            turn.error = { message: "Mock turn failed" };
          }
          this._send(socket, { method: "turn/completed", params: { threadId: t.id, turn } });
          // Stale start response arrives after the completion notification.
          reply({ turn: { id: turnId, status: "inProgress", items: [], error: null } });
          this.activeTurns.delete(t.id);
          return;
        }

        reply({ turn });

        this._send(socket, {
          method: "turn/started",
          params: { threadId: t.id, turn },
        });

        // Stay-open mode for steer/interrupt testing
        if (text.includes("__HOLD_OPEN__")) {
          this._send(socket, {
            method: "item/agentMessage/delta",
            params: { threadId: t.id, turnId, delta: "Working..." },
          });
          return;
        }

        // Approval testing flow
        if (text.includes("__REQUIRE_APPROVAL__")) {
          const reqId = this.nextServerReqId++;
          this.pendingServerRequests.set(String(reqId), (approvalRes) => {
            this._send(socket, {
              method: "serverRequest/resolved",
              params: { requestId: reqId },
            });
            const finalText = `Approved decision=${approvalRes?.decision}`;
            turn.status = "completed";
            turn.items.push({
              type: "agentMessage",
              id: `a_${turnId}`,
              text: finalText,
            });
            this._send(socket, {
              method: "item/agentMessage/delta",
              params: { threadId: t.id, turnId, delta: finalText },
            });
            this._send(socket, {
              method: "turn/completed",
              params: { threadId: t.id, turn },
            });
            this.activeTurns.delete(t.id);
          });

          setTimeout(() => {
            this._send(socket, {
              id: reqId,
              method: "item/commandExecution/requestApproval",
              params: {
                threadId: t.id,
                turnId,
                command: "echo hello-from-codex",
                cwd: t.cwd,
              },
            });
          }, 20);
          return;
        }

        // Normal streaming completion + >=80% context usage telemetry test
        setTimeout(() => {
          this._send(socket, {
            method: "thread/tokenUsage/updated",
            params: {
              threadId: t.id,
              turnId,
              tokenUsage: {
                modelContextWindow: 100000,
                last: { totalTokens: 85000 },
                total: { totalTokens: 85000 },
              },
            },
          });
          const answer = `Echo: ${text}`;
          this._send(socket, {
            method: "item/agentMessage/delta",
            params: { threadId: t.id, turnId, delta: "Echo: " },
          });
          this._send(socket, {
            method: "item/agentMessage/delta",
            params: { threadId: t.id, turnId, delta: text },
          });
          turn.status = "completed";
          turn.items.push({
            type: "agentMessage",
            id: `a_${turnId}`,
            text: answer,
          });
          this._send(socket, {
            method: "turn/completed",
            params: { threadId: t.id, turn },
          });
          this.activeTurns.delete(t.id);
        }, 25);
        return;
      }

      case "turn/steer": {
        const active = this.activeTurns.get(params.threadId);
        if (!active || active.turnId !== params.expectedTurnId) {
          return fail(-32005, "No matching active turn to steer");
        }
        active.steered.push(params.input);
        return reply({ steered: true, turnId: active.turnId });
      }

      case "turn/interrupt": {
        const active = this.activeTurns.get(params.threadId);
        if (!active || active.turnId !== params.turnId) {
          return fail(-32005, "No matching active turn to interrupt");
        }
        active.turn.status = "interrupted";
        reply({ interrupted: true });
        this._send(socket, {
          method: "turn/completed",
          params: { threadId: params.threadId, turn: active.turn },
        });
        this.activeTurns.delete(params.threadId);
        return;
      }

      case "review/start": {
        const t = this.threads.get(params.threadId);
        if (!t) return fail(-32004, "Thread not found");
        const turnId = `turn_${this.turnCounter++}`;
        const turn = {
          id: turnId,
          status: "completed",
          items: [
            {
              type: "agentMessage",
              id: `rev_${turnId}`,
              text: `Review completed for ${params.target?.type}`,
            },
          ],
          error: null,
        };
        t.turns.push(turn);
        reply({ turn });
        setTimeout(() => {
          this._send(socket, {
            method: "turn/completed",
            params: { threadId: t.id, turn },
          });
        }, 15);
        return;
      }

      default:
        return fail(-32601, `Unknown mock method: ${method}`);
    }
  }
}
