import net from "node:net";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { EventEmitter } from "node:events";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/**
 * Shared RFC 6455 WebSocket framer over any bidirectional Node stream
 * (net.Socket to Unix domain socket, or child_process stdio from `codex app-server proxy`).
 */
export class StreamWebSocket extends EventEmitter {
  constructor(readable, writable, destroyFn) {
    super();
    this._readable = readable;
    this._writable = writable;
    this._destroyFn = destroyFn;
    this.connected = false;
    this.closed = false;
    this._handshakeDone = false;
    this._buffer = Buffer.alloc(0);
    this._fragOpcode = null;
    this._fragChunks = [];
  }

  performHandshake(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString("base64");
      const expectedAccept = crypto
        .createHash("sha1")
        .update(key + WS_GUID)
        .digest("base64");

      let settled = false;
      const fail = (err) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          this.close();
          reject(err);
        }
      };

      const timer = setTimeout(() => {
        fail(new Error(`WebSocket handshake timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this._failHandshake = fail;
      this._readable.on("data", (chunk) => {
        if (this.closed) return;
        this._buffer = Buffer.concat([this._buffer, chunk]);
        if (!this._handshakeDone) {
          const headerEnd = this._buffer.indexOf("\r\n\r\n");
          if (headerEnd === -1) return;

          const headerStr = this._buffer.subarray(0, headerEnd).toString("utf8");
          this._buffer = this._buffer.subarray(headerEnd + 4);

          const lines = headerStr.split("\r\n");
          const statusLine = lines[0] || "";
          if (!statusLine.includes("101")) {
            fail(new Error(`WebSocket upgrade failed: ${statusLine}`));
            return;
          }

          const headers = {};
          for (let i = 1; i < lines.length; i++) {
            const idx = lines[i].indexOf(":");
            if (idx > 0) {
              headers[lines[i].slice(0, idx).trim().toLowerCase()] = lines[i]
                .slice(idx + 1)
                .trim();
            }
          }

          if (headers["sec-websocket-accept"] !== expectedAccept) {
            fail(new Error("WebSocket upgrade failed: invalid Sec-WebSocket-Accept"));
            return;
          }

          this._handshakeDone = true;
          this.connected = true;
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve();
          }
          if (this._buffer.length > 0) {
            this._drainFrames();
          }
        } else {
          this._drainFrames();
        }
      });

      this._readable.on("error", (err) => this.handleStreamError(err));
      if (this._writable !== this._readable) {
        this._writable.on("error", (err) => this.handleStreamError(err));
      }
      this._readable.on("close", () =>
        this.handleStreamError(new Error("Stream closed during WebSocket handshake"), { silent: true })
      );

      const req = [
        "GET / HTTP/1.1",
        "Host: localhost",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Key: ${key}`,
        "Sec-WebSocket-Version: 13",
        "",
        "",
      ].join("\r\n");

      try {
        this._writable.write(req);
      } catch (err) {
        fail(err);
      }
    });
  }

  handleStreamError(err, { silent = false } = {}) {
    if (this.closed) return;
    if (!this._handshakeDone) {
      this._failHandshake?.(err);
      return;
    }
    if (!silent && this.listenerCount("error")) this.emit("error", err);
    this.close();
  }

  _drainFrames() {
    while (this._buffer.length >= 2) {
      const b0 = this._buffer[0];
      const b1 = this._buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this._buffer.length < 4) return;
        payloadLen = this._buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this._buffer.length < 10) return;
        const bigLen = this._buffer.readBigUInt64BE(2);
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskBytes = masked ? 4 : 0;
      if (this._buffer.length < offset + maskBytes + payloadLen) return;

      let payload = this._buffer.subarray(
        offset + maskBytes,
        offset + maskBytes + payloadLen
      );
      if (masked) {
        const mask = this._buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ mask[i & 3];
        }
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this._buffer = this._buffer.subarray(offset + maskBytes + payloadLen);

      if (opcode === 0x8) {
        this._sendFrame(0x8, Buffer.alloc(0));
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this._sendFrame(0xa, payload);
        continue;
      }
      if (opcode === 0xa) {
        continue;
      }

      if (opcode !== 0x0) {
        this._fragOpcode = opcode;
        this._fragChunks = [payload];
      } else {
        this._fragChunks.push(payload);
      }

      if (fin) {
        const full =
          this._fragChunks.length === 1
            ? this._fragChunks[0]
            : Buffer.concat(this._fragChunks);
        const msgOpcode = this._fragOpcode;
        this._fragOpcode = null;
        this._fragChunks = [];

        if (msgOpcode === 0x1) {
          this.emit("message", full.toString("utf8"));
        } else if (msgOpcode === 0x2) {
          this.emit("message", full);
        }
      }
    }
  }

  _sendFrame(opcode, payloadBuf) {
    if (this.closed || !this._writable || this._writable.destroyed) return;
    const len = payloadBuf.length;
    let headerLen = 2;
    if (len >= 126 && len < 65536) headerLen = 4;
    else if (len >= 65536) headerLen = 10;

    const mask = crypto.randomBytes(4);
    const frame = Buffer.allocUnsafe(headerLen + 4 + len);
    frame[0] = 0x80 | (opcode & 0x0f);

    if (len < 126) {
      frame[1] = 0x80 | len;
    } else if (len < 65536) {
      frame[1] = 0x80 | 126;
      frame.writeUInt16BE(len, 2);
    } else {
      frame[1] = 0x80 | 127;
      frame.writeBigUInt64BE(BigInt(len), 2);
    }

    mask.copy(frame, headerLen);
    for (let i = 0; i < len; i++) {
      frame[headerLen + 4 + i] = payloadBuf[i] ^ mask[i & 3];
    }

    this._writable.write(frame);
  }

  send(text) {
    if (!this.connected) {
      throw new Error("Transport is not connected");
    }
    const buf = Buffer.isBuffer(text) ? text : Buffer.from(String(text), "utf8");
    this._sendFrame(0x1, buf);
  }

  close() {
    const wasConnected = this.connected;
    this.connected = false;
    this.closed = true;
    try {
      this._destroyFn?.();
    } catch {
      // ignore
    }
    if (wasConnected) {
      this.emit("close");
    }
  }
}

/**
 * Direct Unix domain socket WebSocket transport to Codex shared app-server daemon.
 */
export async function connectUnixSocketTransport(socketPath, timeoutMs = 10000) {
  const socket = await new Promise((resolve, reject) => {
    const s = net.createConnection(socketPath);
    const timer = setTimeout(() => {
      s.destroy();
      reject(new Error(`Timed out connecting to Unix socket ${socketPath}`));
    }, timeoutMs);
    s.once("connect", () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const ws = new StreamWebSocket(socket, socket, () => {
    if (!socket.destroyed) {
      socket.end();
      socket.destroy();
    }
  });
  await ws.performHandshake(timeoutMs);
  return ws;
}

/**
 * Proxy WebSocket transport via `codex app-server proxy --sock <path>`.
 * Useful on Windows or when direct Unix socket access is delegated to Codex CLI.
 */
export async function connectProxyTransport({ codexBin, socketPath, env }, timeoutMs = 10000) {
  const args = ["app-server", "proxy"];
  if (socketPath) args.push("--sock", socketPath);

  const child = spawn(codexBin, args, {
    stdio: ["pipe", "pipe", "pipe"],
    env: env || process.env,
  });

  let stderrBuf = "";
  child.stderr.on("data", (d) => {
    stderrBuf = (stderrBuf + d.toString("utf8")).slice(-2000);
  });

  const ws = new StreamWebSocket(child.stdout, child.stdin, () => {
    try {
      child.stdin.end();
    } catch {}
    if (!child.killed) {
      child.kill();
    }
  });

  child.on("error", (err) => ws.handleStreamError(err));
  child.on("close", (code, signal) => {
    ws.handleStreamError(new Error(`Codex proxy exited (${signal ?? code})`), { silent: true });
  });

  try {
    await ws.performHandshake(timeoutMs);
    return ws;
  } catch (err) {
    ws.close();
    const detail = stderrBuf.trim() ? ` (${stderrBuf.trim()})` : "";
    throw new Error(`${err.message}${detail}`);
  }
}

/**
 * Standalone stdio JSONL transport spawning `codex app-server --listen stdio://`.
 * Used for isolated subagent mode or fallback when daemon is unavailable.
 */
export class StdioJsonlTransport extends EventEmitter {
  constructor({ codexBin, args = ["app-server", "--listen", "stdio://"], cwd, env }) {
    super();
    this.codexBin = codexBin;
    this.args = args;
    this.cwd = cwd;
    this.env = env || process.env;
    this.child = null;
    this.rl = null;
    this.connected = false;
    this.closed = false;
  }

  async connect() {
    this.child = spawn(this.codexBin, this.args, {
      cwd: this.cwd || undefined,
      env: this.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    const spawned = new Promise((resolve, reject) => {
      this.child.once("spawn", resolve);
      this.child.once("error", reject);
    });
    const onError = (err) => {
      if (this.closed) return;
      if (this.listenerCount("error")) this.emit("error", err);
      this.close();
    };
    this.child.on("error", onError);
    this.child.stdin.on("error", onError);
    this.rl = readline.createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    this.rl.on("error", onError);
    this.rl.on("line", (line) => {
      const trimmed = line.trim();
      if (trimmed) this.emit("message", trimmed);
    });

    this.child.stderr.on("data", (d) => {
      process.stderr.write(`[codex-stdio] ${d.toString("utf8")}`);
    });

    this.child.on("close", () => this.close());

    await spawned;
    if (this.closed) throw new Error("Codex stdio process closed during startup");
    this.connected = true;
    return this;
  }

  send(text) {
    if (!this.connected || !this.child || this.child.stdin.destroyed) {
      throw new Error("Stdio transport is not connected");
    }
    const line = typeof text === "string" ? text : text.toString("utf8");
    this.child.stdin.write(`${line}\n`);
  }

  close() {
    const wasConnected = this.connected;
    this.connected = false;
    this.closed = true;
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
    if (this.child) {
      try {
        this.child.stdin.end();
      } catch {}
      if (this.child.pid && !this.child.killed && this.child.exitCode === null && this.child.signalCode === null) {
        this.child.kill();
      }
    }
    if (wasConnected) {
      this.emit("close");
    }
  }
}
