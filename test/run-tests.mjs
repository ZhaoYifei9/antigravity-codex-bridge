import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { CodexAppServerClient } from "../src/codex-client.mjs";
import { createMcpServer } from "../src/server.mjs";
import { APP_UI_URI } from "../src/tools.mjs";
import { validateLocalImages } from "../src/validators.mjs";
import { MockCodexAppServer } from "./mock-app-server.mjs";

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "codex-bridge-test-"));
const sockPath = path.join(tmpBase, "mock-app-server.sock");

describe("antigravity-codex-bridge end-to-end suite", () => {
  let mockServer;
  let client;
  let mcp;
  let responses;
  let rpcId = 1;

  async function callMcp(method, params = {}) {
    const id = rpcId++;
    responses.length = 0;
    await mcp.handleMessage({ jsonrpc: "2.0", id, method, params });
    const match = responses.find((r) => r.id === id);
    assert.ok(match, `Expected MCP response for ${method}`);
    return match;
  }

  async function callTool(name, args = {}, meta = undefined) {
    const params = meta ? { name, arguments: args, _meta: meta } : { name, arguments: args };
    const res = await callMcp("tools/call", params);
    assert.ok(res.result, `Expected result for tool ${name}`);
    assert.equal(res.result.isError, false, `Tool ${name} errored: ${res.result.content?.[0]?.text}`);
    return {
      raw: res.result,
      parsed: res.result.structuredContent ?? JSON.parse(res.result.content[0].text),
    };
  }

  before(async () => {
    mockServer = new MockCodexAppServer(sockPath);
    await mockServer.start();
    client = new CodexAppServerClient({
      mode: "daemon",
      transport: "unix",
      socketPath: sockPath,
    });
    responses = [];
    mcp = createMcpServer({
      client,
      send: (msg) => responses.push(msg),
    });
  });

  after(async () => {
    client.close();
    await mockServer.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it("negotiates MCP initialize, resources/list, resources/read, and tools/list metadata", async () => {
    const init = await callMcp("initialize", { protocolVersion: "2025-06-18" });
    assert.equal(init.result.protocolVersion, "2025-06-18");
    assert.ok(init.result.capabilities.tools);
    assert.ok(init.result.capabilities.resources);

    const resList = await callMcp("resources/list");
    assert.equal(resList.result.resources[0].uri, APP_UI_URI);
    assert.equal(resList.result.resources[0].mimeType, "text/html;profile=mcp-app");

    const resRead = await callMcp("resources/read", { uri: APP_UI_URI });
    assert.equal(resRead.result.contents[0].mimeType, "text/html;profile=mcp-app");
    assert.ok(resRead.result.contents[0].text.includes("<!doctype html>"));

    const toolList = await callMcp("tools/list");
    const cc = toolList.result.tools.find((t) => t.name === "codex_control_center");
    assert.equal(cc._meta.ui.resourceUri, APP_UI_URI);
    assert.equal(cc._meta["com.google.antigravity/ui"].entrypoints.length, 2);

    const uiOverview = toolList.result.tools.find((t) => t.name === "codex_ui_overview");
    assert.deepEqual(uiOverview._meta.ui.visibility, ["app"]);
  });

  it("connects to shared daemon Unix socket and returns status, models, and rate limits", async () => {
    const { parsed: st } = await callTool("codex_status", { autoStart: false });
    assert.equal(st.connected, true);
    assert.equal(st.activeMode, "daemon:unix");
    assert.equal(st.account.account.planType, "plus");
    assert.equal(st.rateLimits.rateLimits.primary.usedPercent, 25);

    const { parsed: models } = await callTool("codex_list_models");
    assert.equal(models.data[0].id, "gpt-6.1-sol");
  });

  it("creates, names, runs a turn with context warning, reads, forks, compacts, and archives a thread", async () => {
    const { parsed: started } = await callTool("codex_start_thread", {
      cwd: tmpBase,
      name: "Demo Thread",
      sandbox: "workspace-write",
    });
    const tid = started.thread.id;
    assert.ok(tid);
    assert.ok(started.operationId);

    const { parsed: turn } = await callTool(
      "codex_send_turn",
      { threadId: tid, prompt: "Hello bridge!", wait: true, timeoutSec: 10 },
      { progressToken: "pt-1" }
    );
    assert.equal(turn.status, "completed");
    assert.equal(turn.assistantText, "Echo: Hello bridge!");
    assert.equal(turn.contextUsage.utilizationPct, 85);
    assert.match(turn.contextUsage.warning, /CONTEXT_WARNING/);

    const { parsed: read } = await callTool("codex_read_thread", {
      threadId: tid,
      mode: "summary",
    });
    assert.equal(read.thread.name, "Demo Thread");
    assert.equal(read.turns.length, 1);

    const { parsed: forked } = await callTool("codex_manage_thread", {
      action: "fork",
      threadId: tid,
      name: "Forked Child",
    });
    assert.equal(forked.forked, true);
    assert.equal(forked.thread.parentThreadId, tid);

    const { parsed: children } = await callTool("codex_list_threads", {
      parentThreadId: tid,
    });
    assert.equal(children.data.length, 1);
    assert.equal(children.data[0].id, forked.thread.id);

    const { parsed: compacted } = await callTool("codex_manage_thread", {
      action: "compact",
      threadId: tid,
    });
    assert.equal(compacted.compactStarted, true);

    await callTool("codex_manage_thread", { action: "archive", threadId: forked.thread.id });
    const { parsed: archivedList } = await callTool("codex_list_threads", { archived: true });
    assert.ok(archivedList.data.some((t) => t.id === forked.thread.id));
  });

  it("handles bidirectional approval request -> pause -> respond -> completion", async () => {
    const { parsed: started } = await callTool("codex_start_thread", { cwd: tmpBase });
    const tid = started.thread.id;

    const { parsed: paused } = await callTool("codex_send_turn", {
      threadId: tid,
      prompt: "__REQUIRE_APPROVAL__",
      wait: true,
      timeoutSec: 5,
    });
    assert.equal(paused.status, "waiting_approval");
    assert.equal(paused.pendingApprovals.length, 1);
    const reqId = paused.pendingApprovals[0].id;
    assert.equal(paused.pendingApprovals[0].method, "item/commandExecution/requestApproval");

    const { parsed: afterApprove } = await callTool("codex_respond_approval", {
      action: "respond",
      requestId: reqId,
      decision: "accept",
      waitSec: 5,
    });
    assert.equal(afterApprove.snapshot.status, "completed");
    assert.equal(afterApprove.snapshot.assistantText, "Approved decision=accept");
  });

  it("supports async turn, mid-turn steering, interruption, and code review", async () => {
    const { parsed: started } = await callTool("codex_start_thread", { cwd: tmpBase });
    const tid = started.thread.id;

    const { parsed: asyncTurn } = await callTool("codex_send_turn", {
      threadId: tid,
      prompt: "__HOLD_OPEN__",
      wait: false,
    });
    assert.equal(asyncTurn.started, true);

    // Wait briefly for turn/started notification
    await new Promise((r) => setTimeout(r, 40));

    const { parsed: steered } = await callTool("codex_steer_turn", {
      threadId: tid,
      prompt: "Focus on tests first",
    });
    assert.equal(steered.steered, true);

    const { parsed: interrupted } = await callTool("codex_interrupt_turn", {
      threadId: tid,
    });
    assert.equal(interrupted.interrupted, true);

    const { parsed: review } = await callTool("codex_review", {
      threadId: tid,
      targetType: "uncommittedChanges",
      wait: true,
      timeoutSec: 5,
    });
    assert.equal(review.status, "completed");
    assert.match(review.assistantText, /uncommittedChanges/);
  });

  it("creates an isolated locked Git worktree and binds a Codex thread to it", async () => {
    const repoDir = path.join(tmpBase, "sample-repo");
    fs.mkdirSync(repoDir);
    execFileSync("git", ["init", "-b", "main"], { cwd: repoDir });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repoDir });
    execFileSync("git", ["config", "user.name", "Tester"], { cwd: repoDir });
    fs.writeFileSync(path.join(repoDir, "README.md"), "# Sample\n");
    execFileSync("git", ["add", "."], { cwd: repoDir });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repoDir });

    const { parsed: res } = await callTool("codex_create_worktree_thread", {
      repoPath: repoDir,
      newBranch: "feat/codex-wt",
      name: "Worktree Task",
      prompt: "Inspect repo",
      wait: true,
      timeoutSec: 5,
    });

    assert.equal(res.worktree.branch, "feat/codex-wt");
    assert.equal(res.worktree.locked, true);
    assert.ok(fs.existsSync(path.join(res.worktree.worktreePath, "README.md")));
    assert.equal(res.thread.cwd, res.worktree.worktreePath);
    assert.equal(res.turn.assistantText, "Echo: Inspect repo");
  });

  it("serves Control Center UI structuredContent and updates config via app-only tools", async () => {
    const { parsed: cc } = await callTool("codex_control_center", { tab: "settings" });
    assert.equal(cc.connected, true);
    assert.equal(cc.initialTab, "settings");
    assert.equal(cc.config.model, "gpt-6.1-sol");

    const { parsed: updated } = await callTool("codex_ui_update_config", {
      model: "gpt-6.1-sol",
      reasoningEffort: "medium",
    });
    assert.equal(updated.overview.config.model_reasoning_effort, "medium");
  });

  it("validates local image inputs safely", () => {
    const imgPath = path.join(tmpBase, "tiny.png");
    fs.writeFileSync(imgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const valid = validateLocalImages([imgPath]);
    assert.equal(valid.length, 1);

    assert.throws(() => validateLocalImages(["/nonexistent/file.png"]), /does not exist/);
    assert.throws(() => validateLocalImages(["\\\\server\\share\\x.png"]), /UNC/);
  });

  it("boots MCP server cleanly when invoked through a symlinked plugin path", async () => {
    const { spawn } = await import("node:child_process");
    const readline = await import("node:readline");
    const linkDir = path.join(tmpBase, "symlinked-plugin");
    fs.symlinkSync(path.resolve(process.cwd()), linkDir);
    const proc = spawn("node", [path.join(linkDir, "src", "server.mjs")], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const rl = readline.createInterface({ input: proc.stdout });
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Symlink server timed out")), 5000);
      rl.once("line", (line) => {
        clearTimeout(timer);
        resolve(JSON.parse(line));
      });
      proc.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early with code ${code}`));
      });
      proc.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
        }) + "\n"
      );
    });
    proc.stdin.end();
    rl.close();
    assert.equal(response.result.serverInfo.name, "antigravity-codex-bridge");
  });
});
