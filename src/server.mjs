#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { CodexAppServerClient } from "./codex-client.mjs";
import { APP_UI_URI, TOOLS, executeTool } from "./tools.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UI_PATH = path.resolve(__dirname, "..", "ui", "dist", "app.html");

const SUPPORTED_MCP_VERSIONS = new Set([
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]);

let cachedHtml = { path: null, mtimeMs: 0, size: 0, content: null };

function readUiHtml() {
  const htmlPath = process.env.CODEX_BRIDGE_UI_HTML
    ? path.resolve(process.env.CODEX_BRIDGE_UI_HTML)
    : DEFAULT_UI_PATH;

  try {
    const stat = fs.statSync(htmlPath);
    if (
      cachedHtml.path === htmlPath &&
      cachedHtml.mtimeMs === stat.mtimeMs &&
      cachedHtml.size === stat.size &&
      cachedHtml.content !== null
    ) {
      return cachedHtml.content;
    }
    const content = fs.readFileSync(htmlPath, "utf8");
    cachedHtml = { path: htmlPath, mtimeMs: stat.mtimeMs, size: stat.size, content };
    return content;
  } catch (err) {
    return `<!doctype html><html><body style="font-family:system-ui;padding:16px"><h3>Codex Bridge UI bundle missing</h3><p>Run <code>npm run build:ui</code> in the plugin directory. (${err.message})</p></body></html>`;
  }
}

export function createMcpServer({ client, send, enableRawRpc }) {
  const sendProgress = (progressToken, progress, message) => {
    if (progressToken === undefined || progressToken === null) return;
    send({
      jsonrpc: "2.0",
      method: "notifications/progress",
      params: {
        progressToken,
        progress,
        message,
      },
    });
  };

  async function handleMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    const { id, method, params } = msg;

    // Notifications (no id) do not receive responses
    if (id === undefined || id === null) {
      return;
    }

    try {
      switch (method) {
        case "initialize": {
          const requested = params?.protocolVersion;
          const protocolVersion = SUPPORTED_MCP_VERSIONS.has(requested)
            ? requested
            : "2025-03-26";
          send({
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion,
              capabilities: {
                tools: { listChanged: false },
                resources: { listChanged: false },
              },
              serverInfo: {
                name: "antigravity-codex-bridge",
                version: "1.0.0",
              },
            },
          });
          return;
        }

        case "ping": {
          send({ jsonrpc: "2.0", id, result: {} });
          return;
        }

        case "resources/list": {
          send({
            jsonrpc: "2.0",
            id,
            result: {
              resources: [
                {
                  uri: APP_UI_URI,
                  name: "Codex Bridge Control Center",
                  description:
                    "Interactive Control Center for shared Codex daemon threads, approvals, settings, and account quota.",
                  mimeType: "text/html;profile=mcp-app",
                  _meta: {
                    ui: {
                      prefersBorder: false,
                    },
                  },
                },
              ],
            },
          });
          return;
        }

        case "resources/read": {
          const uri = params?.uri;
          if (uri !== APP_UI_URI) {
            send({
              jsonrpc: "2.0",
              id,
              error: { code: -32602, message: `Unknown resource URI: ${uri}` },
            });
            return;
          }
          send({
            jsonrpc: "2.0",
            id,
            result: {
              contents: [
                {
                  uri: APP_UI_URI,
                  mimeType: "text/html;profile=mcp-app",
                  text: readUiHtml(),
                  _meta: {
                    ui: {
                      prefersBorder: false,
                    },
                  },
                },
              ],
            },
          });
          return;
        }

        case "tools/list": {
          send({
            jsonrpc: "2.0",
            id,
            result: { tools: TOOLS },
          });
          return;
        }

        case "tools/call": {
          const toolName = params?.name;
          const toolArgs = params?.arguments === undefined ? {} : params.arguments;
          const progressToken = params?._meta?.progressToken;
          const emitProgress =
            progressToken !== undefined && progressToken !== null
              ? (progress, message) => sendProgress(progressToken, progress, message)
              : null;

          try {
            const out = await executeTool(client, toolName, toolArgs, { emitProgress, enableRawRpc });
            const text =
              typeof out.text === "string"
                ? out.text
                : JSON.stringify(out.data, null, 2);

            const result = {
              content: [{ type: "text", text }],
              isError: false,
            };
            if (out.structuredContent !== undefined) {
              result.structuredContent = out.structuredContent;
            }
            send({ jsonrpc: "2.0", id, result });
          } catch (err) {
            send({
              jsonrpc: "2.0",
              id,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify(
                      {
                        error: err.message,
                        code: err.code ?? undefined,
                        data: err.data ?? undefined,
                      },
                      null,
                      2
                    ),
                  },
                ],
                isError: true,
              },
            });
          }
          return;
        }

        default: {
          send({
            jsonrpc: "2.0",
            id,
            error: {
              code: -32601,
              message: `Method not found: ${method}`,
            },
          });
        }
      }
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32603,
          message: err.message || "Internal error",
        },
      });
    }
  }

  return { handleMessage };
}

function main() {
  const client = new CodexAppServerClient();
  const send = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
  const server = createMcpServer({ client, send });

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: `Parse error: ${err.message}` },
      });
      return;
    }
    server.handleMessage(parsed);
  });

  const shutdown = () => {
    client.close();
    process.exit(0);
  };

  rl.on("close", shutdown);
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

function isEntryPoint() {
  if (!process.argv[1]) return false;
  try {
    return (
      fs.realpathSync(process.argv[1]) ===
      fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isEntryPoint()) {
  main();
}
