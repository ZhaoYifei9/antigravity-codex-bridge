import readline from "node:readline";

const lines = readline.createInterface({ input: process.stdin });
let initialized = false;
let handshakeStarted = false;

lines.on("line", (line) => {
  const msg = JSON.parse(line);
  if (msg.method === "initialized" && handshakeStarted) {
    initialized = true;
    return;
  }
  let result;
  if (msg.method === "initialize" && msg.params?.clientInfo?.name === "antigravity-codex-bridge") {
    handshakeStarted = true;
    result = { userAgent: "mock-stdio" };
  } else if (initialized && msg.method === "mock/echo") {
    result = { ...msg.params, transport: "stdio" };
  } else {
    process.stdout.write(JSON.stringify({
      id: msg.id,
      error: { code: -32601, message: "Unknown RPC or incomplete handshake" },
    }) + "\n");
    return;
  }
  process.stdout.write(JSON.stringify({ id: msg.id, result }) + "\n");
});
