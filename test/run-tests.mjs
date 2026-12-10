import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { Duplex, PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { CodexAppServerClient, summarizeItem } from "../src/codex-client.mjs";
import { createMcpServer } from "../src/server.mjs";
import { APP_UI_URI, executeTool } from "../src/tools.mjs";
import { connectProxyTransport, StreamWebSocket } from "../src/transport.mjs";
import { validateLocalImages } from "../src/validators.mjs";
import { renderMarkdown } from "../ui/src/markdown.js";
import { MockCodexAppServer } from "./mock-app-server.mjs";

function loadUiSource() {
  return fs.readFileSync(new URL("../ui/src/main.js", import.meta.url), "utf8")
    .replace(/^import [\s\S]+? from "@modelcontextprotocol\/ext-apps";/, "")
    .replace(/^import \{ renderMarkdown \} from "\.\/markdown\.js";$/m, "")
    .replace(/boot\(\);\s*$/, "");
}

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "cb-test-"));
const sockPath = path.join(tmpBase, "mock.sock");

// The same WebSocket frames and mock RPC server can run over pipes when a
// sandbox denies Unix socket binding. CI normally exercises the real socket.
class InMemoryDaemonClient extends CodexAppServerClient {
  async _openDaemonAndHandshake() {
    this._resetTransport();
    const fromServer = new PassThrough();
    const toServer = new PassThrough();
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, callback) { fromServer.write(chunk, encoding, callback); },
      destroy(err, callback) {
        toServer.destroy();
        fromServer.destroy();
        callback(err);
      },
    });
    toServer.on("data", (chunk) => socket.push(chunk));
    this.mock._handleSocket(socket);
    const transport = new StreamWebSocket(fromServer, toServer, () => socket.destroy());
    await transport.performHandshake();
    this.activeMode = "daemon:memory";
    await this._attachAndInitialize(transport);
  }
}

function initRepo(repoDir) {
  fs.mkdirSync(repoDir);
  const git = (...args) => execFileSync("git", args, { cwd: repoDir, encoding: "utf8" }).trim();
  git("init", "-b", "main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Tester");
  fs.writeFileSync(path.join(repoDir, "README.md"), "# Sample\n");
  git("add", "README.md");
  const commit = git("commit-tree", git("write-tree"), "-m", "init");
  git("update-ref", "refs/heads/main", commit);
  return commit;
}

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
    const options = { mode: "daemon", transport: "unix", socketPath: sockPath, enableRawRpc: false };
    try {
      await mockServer.start();
      client = new CodexAppServerClient(options);
    } catch (err) {
      if (!["EPERM", "EACCES"].includes(err.code) || process.env.GITHUB_ACTIONS === "true") throw err;
      await mockServer.stop();
      console.warn(`Unix socket binding unavailable (${err.code}); exercising daemon WebSocket RPC over in-memory streams.`);
      client = new InMemoryDaemonClient(options);
      client.mock = mockServer;
    }
    const desktopBin = path.join(tmpBase, "mock-codex");
    fs.writeFileSync(desktopBin, '#!/bin/sh\n[ "$1" = app ] || exit 1\nprintf "%s\\n" "$@" > "$(dirname "$0")/desktop.log"\n', { mode: 0o755 });
    client.codexBin = desktopBin;
    responses = [];
    mcp = createMcpServer({
      client,
      send: (msg) => responses.push(msg),
    });
  });

  after(async () => {
    client?.close();
    await mockServer?.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it("shows shared daemon activity even when the bridge did not start the turn", async () => {
    const external = { id: "desktop-thread", cwd: "/work/desktop", updatedAt: 1, status: { type: "active" } };
    mockServer.threads.set(external.id, external);
    try {
      assert.equal(client.threads.has(external.id), false);
      const { parsed } = await callTool("codex_ui_overview");
      const thread = parsed.threads.find((th) => th.id === external.id);
      assert.equal(thread.liveStatus, "active");
      assert.equal(thread.activeTurnId, null);
      // Exercise the UI's independent recognition of the daemon status, even
      // if the connection-local live status says idle.
      const olderProject = { ...thread, liveStatus: "idle" };
      const html = vm.runInNewContext(loadUiSource() + `
        state.data = { threads: [
          ...Array.from({ length: 6 }, (_, i) => ({ id: i, cwd: "/work/" + i, updatedAt: 100 + i })),
          olderProject,
        ] };
        initDefaultExpanded(state.data.threads);
        if (state.expandedProjects.has(olderProject.cwd)) throw new Error("Fixture must start collapsed");
        state.inspectedThreadId = olderProject.id;
        renderThreadsTab();
      `, { navigator: { language: "en" }, App: class {}, renderMarkdown, olderProject });
      assert.match(html, /data-toggle-project="\/work\/desktop" aria-expanded="true"/);
      assert.match(html, /data-inspect="desktop-thread"[\s\S]*?status-dot running/);
      assert.match(html, /data-thread-action="interrupt" data-tid="desktop-thread"/);
    } finally {
      mockServer.threads.delete(external.id);
    }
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
    assert.equal(st.activeMode, client instanceof InMemoryDaemonClient ? "daemon:memory" : "daemon:unix");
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
    assert.equal(started.thread.name, "Demo Thread");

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
    const { parsed: stopped } = await callTool("codex_poll_thread", {
      threadId: tid, turnId: asyncTurn.turnId, waitSec: 1,
    });
    assert.equal(stopped.status, "interrupted");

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
    initRepo(repoDir);

    const { parsed: res } = await callTool("codex_create_worktree_thread", {
      repoPath: repoDir,
      newBranch: "feat/codex-wt",
      name: "Worktree Task",
      openInDesktop: true,
      prompt: "Inspect repo",
      wait: true,
      timeoutSec: 5,
    });

    assert.equal(res.worktree.branch, "feat/codex-wt");
    assert.equal(res.worktree.locked, true);
    assert.ok(fs.existsSync(path.join(res.worktree.worktreePath, "README.md")));
    assert.equal(res.thread.cwd, res.worktree.worktreePath);
    assert.equal(res.thread.name, "Worktree Task");
    assert.deepEqual(res.desktop, { opened: true, path: res.worktree.worktreePath });
    assert.equal(fs.readFileSync(path.join(tmpBase, "desktop.log"), "utf8"), `app\n${res.worktree.worktreePath}\n`);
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

  it("gates raw RPC by exact environment value or explicit client/server option", async () => {
    const request = { name: "codex_rpc", arguments: { method: "config/read" } };
    const environmentKey = "CODEX_BRIDGE_ENABLE_RAW_RPC";
    const previousValue = process.env[environmentKey];
    const oldMcp = mcp;
    try {
      for (const value of [undefined, "true", "0", "1"]) {
        if (value === undefined) delete process.env[environmentKey];
        else process.env[environmentKey] = value;
        const fresh = new CodexAppServerClient();
        let calls = 0;
        fresh.request = async (method) => {
          calls++;
          assert.equal(method, request.arguments.method);
          return { ok: true };
        };
        mcp = createMcpServer({ client: fresh, send: (msg) => responses.push(msg) });
        const reply = await callMcp("tools/call", request);
        assert.equal(reply.result.isError, value !== "1");
        if (value !== "1") assert.match(reply.result.content[0].text, /CODEX_BRIDGE_ENABLE_RAW_RPC=1/);
        assert.equal(calls, value === "1" ? 1 : 0);
      }

      delete process.env[environmentKey];
      const explicit = new CodexAppServerClient({ enableRawRpc: true });
      explicit.request = async () => ({ ok: true });
      assert.deepEqual((await executeTool(explicit, request.name, request.arguments)).data, { ok: true });

      mcp = createMcpServer({ client, send: (msg) => responses.push(msg), enableRawRpc: true });
      const enabled = await callMcp("tools/call", request);
      assert.equal(enabled.result.isError, false);
      assert.equal(JSON.parse(enabled.result.content[0].text).config.model, "gpt-6.1-sol");
    } finally {
      mcp = oldMcp;
      if (previousValue === undefined) delete process.env[environmentKey];
      else process.env[environmentKey] = previousValue;
    }
  });

  it("keeps completed and failed turn states when the notification precedes the start response", async () => {
    const { parsed: started } = await callTool("codex_start_thread", { cwd: tmpBase });
    const threadId = started.thread.id;
    const { parsed: completed } = await callTool("codex_send_turn", {
      threadId, prompt: "__COMPLETE_BEFORE_RESPONSE__", wait: false,
    });
    assert.equal(completed.status, "completed");
    assert.equal(completed.assistantText, "Already complete");
    assert.equal(client.threads.get(threadId).activeTurnId, null);

    const { parsed: failed } = await callTool("codex_send_turn", {
      threadId, prompt: "__FAIL_BEFORE_RESPONSE__", wait: true, timeoutSec: 1,
    });
    assert.equal(failed.status, "failed");
    assert.equal(failed.error.message, "Mock turn failed");
    assert.equal(client.getTurnSnapshot(threadId, completed.turnId).status, "completed");
  });

  it("returns timeout only to the waiter and wakes pending waiters on disconnect", async () => {
    const { parsed: started } = await callTool("codex_start_thread", { cwd: tmpBase });
    const threadId = started.thread.id;
    const { parsed: run } = await callTool("codex_send_turn", { threadId, prompt: "__HOLD_OPEN__", wait: false });
    assert.equal(run.status, "inProgress");
    const { parsed: waited } = await callTool("codex_poll_thread", { threadId, waitSec: 0.01 });
    assert.equal(waited.status, "timeout");
    assert.equal(client.getTurnSnapshot(threadId, run.turnId).status, "inProgress");

    const waiting = client.waitForTurn(threadId, run.turnId, 5000);
    for (const socket of mockServer.sockets) socket.destroy();
    assert.equal((await waiting).status, "disconnected");
    await client.ensureConnected({ autoStart: false });
    assert.equal(client.getTurnSnapshot(threadId, run.turnId).status, "disconnected");
  });

  it("invalidates pending approvals on disconnect and rejects stale replies after ID reuse", async () => {
    const { parsed: started } = await callTool("codex_start_thread", { cwd: tmpBase });
    const { parsed: blocked } = await callTool("codex_send_turn", {
      threadId: started.thread.id, prompt: "__REQUIRE_APPROVAL__", timeoutSec: 1,
    });
    const old = blocked.pendingApprovals[0];
    assert.equal(old.epoch, client.connectionEpoch);
    const closed = once(client.transport, "close");
    for (const socket of mockServer.sockets) socket.destroy();
    await closed;
    assert.equal(client.pendingApprovals.size, 0);
    assert.equal(client.getTurnSnapshot(started.thread.id, blocked.turnId).status, "disconnected");
    assert.ok(client.connectionEpoch > old.epoch);
    await client.ensureConnected({ autoStart: false });

    const socket = [...mockServer.sockets].find((s) => !s.destroyed);
    const next = once(client, "approvalRequested");
    mockServer._send(socket, { id: old.id, method: old.method, params: old.params });
    const [current] = await next;
    assert.notEqual(current.epoch, old.epoch);
    const args = { action: "respond", requestId: old.id, decision: "accept" };
    await assert.rejects(executeTool(client, "codex_respond_approval", { ...args, epoch: old.epoch }), /this connection/);
    await assert.rejects(executeTool(client, "codex_respond_approval", args), /provide its current epoch/);
    mockServer.pendingServerRequests.delete(String(old.id));
    await executeTool(client, "codex_respond_approval", { ...args, epoch: current.epoch });
    assert.equal(client.pendingApprovals.size, 0);
  });

  it("validates write parameters and routes approval responses by request method", async () => {
    const invalid = [
      ["codex_ui_update_config", { model: "  " }, /model.*non-empty/],
      ["codex_ui_update_config", { reasoningEffort: "invalid" }, /Unsupported reasoningEffort/],
      ["codex_manage_thread", { action: "archive", threadId: " " }, /threadId.*non-empty/],
      ["codex_manage_thread", { action: "rename", threadId: "t", name: 10 }, /name.*non-empty/],
      ["codex_manage_thread", { action: "nonsense", threadId: "t" }, /action must be one of/],
      ["codex_manage_thread", { action: "archive", threadId: "t", beforeTurnId: "turn" }, /beforeTurnId is not valid/],
      ["codex_send_turn", { threadId: "t", prompt: "test", approvalPolicy: "invalid" }, /approvalPolicy must be one of/],
      ["codex_ui_thread_action", { action: "openDesktop", threadId: "", cwd: tmpBase }, /threadId/],
      ["codex_respond_approval", { action: "delete", requestId: 1 }, /action must be one of/],
      ["codex_respond_approval", { action: "respond", requestId: "" }, /requestId.*non-empty/],
      ["codex_start_thread", { cwd: tmpBase, openInDesktop: "true" }, /openInDesktop.*boolean/],
    ];
    for (const [name, args, error] of invalid) await assert.rejects(executeTool(client, name, args), error);

    const socket = [...mockServer.sockets].find((s) => !s.destroyed);
    async function approval(method, params, badArgs, goodArgs, expectedResult) {
      const requestId = mockServer.nextServerReqId++;
      const requested = once(client, "approvalRequested");
      mockServer._send(socket, { id: requestId, method, params });
      const [req] = await requested;
      const response = new Promise((resolve) => mockServer.pendingServerRequests.set(String(requestId), resolve));
      for (const payload of badArgs) {
        await assert.rejects(executeTool(client, "codex_ui_respond_approval", { requestId, ...payload }));
        assert.ok(client.pendingApprovals.has(String(requestId)));
      }
      await executeTool(client, "codex_ui_respond_approval", { requestId, epoch: req.epoch, ...goodArgs });
      assert.deepEqual(await response, expectedResult);
    }
    await approval("item/tool/requestUserInput", { questions: [{ id: "color" }] },
      [{ decision: "accept" }, { answers: { color: false } }, { answers: { other: "blue" } }],
      { answers: { color: ["blue"] } }, { answers: { color: { answers: ["blue"] } } });
    await approval("item/permissions/requestApproval", {},
      [{ decision: "accept" }, { rawResult: [] }],
      { rawResult: { permissions: {} } }, { permissions: {} });
    await approval("item/fileChange/requestApproval", {},
      [{ decision: "approved" }, { rawResult: { decision: "accept" } }],
      { decision: "decline" }, { decision: "decline" });
    await approval("execCommandApproval", {},
      [{ answers: { question: "yes" } }],
      { decision: "acceptForSession" }, { decision: "approved_for_session" });
    await approval("applyPatchApproval", {}, [],
      { decision: "decline" }, { decision: { denied: { rejection: "Declined by user" } } });
  });

  it("opens only existing directories and supports Desktop actions for new and saved threads", async () => {
    const desktopLog = path.join(tmpBase, "desktop.log");
    fs.rmSync(desktopLog, { force: true });
    const file = path.join(tmpBase, "not-directory");
    fs.writeFileSync(file, "not a directory");
    for (const [projectPath, error] of [
      [" ", /path.*non-empty/],
      [tmpBase + "\0", /path.*non-empty/],
      [file, /not a directory/],
      [path.join(tmpBase, "missing"), /does not exist/],
    ]) {
      await assert.rejects(executeTool(client, "codex_open_project", { path: projectPath }), error);
    }
    assert.equal(fs.existsSync(desktopLog), false);

    const projectPath = path.join(tmpBase, "project with spaces");
    fs.mkdirSync(projectPath);
    const relative = path.relative(process.cwd(), projectPath);
    const { parsed: opened } = await callTool("codex_open_project", { path: relative });
    assert.deepEqual(opened, { opened: true, path: projectPath });
    assert.equal(fs.readFileSync(desktopLog, "utf8"), `app\n${projectPath}\n`);
    fs.rmSync(desktopLog);
    const { parsed: started } = await callTool("codex_start_thread", { cwd: projectPath, openInDesktop: true });
    assert.deepEqual(started.desktop, opened);
    assert.equal(fs.readFileSync(desktopLog, "utf8"), `app\n${projectPath}\n`);
    fs.rmSync(desktopLog);
    const { parsed: fromCard } = await callTool("codex_ui_thread_action", {
      action: "openDesktop", threadId: started.thread.id,
    });
    assert.deepEqual(fromCard, opened);
    assert.equal(fs.readFileSync(desktopLog, "utf8"), `app\n${projectPath}\n`);
  });

  it("records recovery details and usable cleanup commands when worktree thread setup fails", async () => {
    const repo = path.join(tmpBase, "recovery's repo");
    const commit = initRepo(repo);
    for (const failure of ["failThreadStart", "failThreadName"]) {
      const worktreePath = path.join(tmpBase, `recovery's ${failure}`);
      const newBranch = `recover/${failure}`;
      mockServer[failure] = true;
      try {
        await assert.rejects(executeTool(client, "codex_create_worktree_thread", {
          repoPath: repo, worktreePath, newBranch, name: "Cannot finish",
        }), (err) => {
          assert.ok(err.message.includes(worktreePath));
          assert.ok(err.message.includes(newBranch));
          assert.ok(err.message.includes(commit));
          const [, operationId] = err.message.match(/operationId=(op_\w+)/);
          const entry = client.getOperation(operationId);
          assert.equal(entry.worktreePath, worktreePath);
          assert.equal(entry.branch, newBranch);
          assert.equal(entry.commit, commit);
          assert.equal(Boolean(entry.threadId), failure === "failThreadName");
          assert.ok(fs.existsSync(worktreePath));
          const [, cleanup] = err.message.split("To remove it after checking for changes: ");
          assert.match(cleanup, /worktree unlock .* && .*worktree remove/);
          execFileSync("/bin/sh", ["-c", cleanup]);
          assert.equal(fs.existsSync(worktreePath), false);
          return true;
        });
      } finally {
        mockServer[failure] = false;
      }
    }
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

it("completes initialize/initialized and RPC against a standalone stdio child process", { timeout: 5000 }, async () => {
  const child = new CodexAppServerClient({
    mode: "stdio",
    codexBin: process.execPath,
    stdioArgs: [fileURLToPath(new URL("./mock-stdio-app-server.mjs", import.meta.url))],
    requestTimeoutMs: 1000,
  });
  try {
    assert.deepEqual(await child.request("mock/echo", { value: "你好" }), { value: "你好", transport: "stdio" });
    assert.equal(child.activeMode, "stdio");
    assert.equal(child.initialized, true);
    assert.equal(child.serverInfo.userAgent, "mock-stdio");
    await assert.rejects(child.request("mock/unknown"), /Unknown RPC/);
  } finally {
    child.close();
  }
});

it("rejects a missing proxy executable during handshake without an unhandled error", async () => {
  await assert.rejects(
    connectProxyTransport({ codexBin: path.join(tmpBase, "no-such-codex") }, 1000),
    /ENOENT/
  );
});

it("renders only the controls appropriate for each approval request", () => {
  const ui = loadUiSource();
  const sandbox = { navigator: { language: "en" }, App: class {}, renderMarkdown };
  const { cmd, input, unknown } = vm.runInNewContext(ui + `
    state.data = { pendingApprovals: [{
      id: 1, epoch: 4, method: "item/fileChange/requestApproval", params: {}
    }] };
    const cmd = renderApprovalsTab();
    state.data.pendingApprovals[0] = { id: 1, epoch: 4, method: "item/tool/requestUserInput",
      params: { questions: [{ id: "one", question: "<question>" }, { id: "two", isSecret: true }] } };
    const input = renderApprovalsTab();
    state.data.pendingApprovals[0] = { id: 1, epoch: 4, method: "other", params: { a: "visible" } };
    ({ cmd, input, unknown: renderApprovalsTab() });
  `, sandbox);
  assert.match(cmd, /data-decision="acceptForSession"/);
  assert.match(cmd, /data-epoch="4"/);
  assert.match(input, /&lt;question&gt;/);
  assert.match(input, /type="password"/);
  assert.match(input, /data-answer-form/);
  assert.doesNotMatch(input, /data-decision/);
  assert.match(unknown, /visible/);
  assert.match(unknown, /Read only/);
  assert.doesNotMatch(unknown, /<button|data-answer-form/);
});

it("fills only the matching approval input when a DOM preset pill is clicked", () => {
  const first = { value: "keep" };
  const second = { value: "", focus() { this.focused = true; } };
  const option = {
    dataset: { answerOption: 'Yes "now" <please>' },
    closest: (selector) => {
      assert.equal(selector, ".field");
      return { querySelector: () => second };
    },
    addEventListener(type, callback) { this[type] = callback; },
  };
  const root = { querySelectorAll: (selector) => selector === "[data-answer-option]" ? [option] : [] };
  const html = vm.runInNewContext(loadUiSource() + `
    bindApprovalEvents(root);
    renderApprovalControls({
      id: 1, epoch: 2, method: "item/tool/requestUserInput",
      params: { questions: [{ id: "first" }, { id: "second", options: [{ label }] }] },
    }, 0);
  `, { navigator: { language: "en" }, App: class {}, root, label: option.dataset.answerOption });
  assert.doesNotMatch(html, /<datalist|\blist=/i);
  assert.match(html, /type="button"[^>]*data-answer-option="Yes &quot;now&quot; &lt;please&gt;"/);
  option.click();
  assert.equal(first.value, "keep");
  assert.equal(second.value, option.dataset.answerOption);
  assert.equal(second.focused, true);
});

it("renders and updates the default model and reasoning effort with DOM buttons", () => {
  const element = (dataset = {}) => ({
    dataset,
    addEventListener(type, callback) { this[type] = callback; },
    setAttribute(name, value) { this[name] = value; },
    focus() { this.focused = true; },
  });
  const trigger = { ...element(), getBoundingClientRect: () => ({ left: 24, width: 300, top: 250, bottom: 280 }) };
  const menu = { hidden: true, style: {}, scrollHeight: 250 };
  const model = element({ modelOption: "quick" });
  const custom = element({ modelOption: "__custom__" });
  const customInput = element();
  const low = element({ effortOption: "low" });
  const modelDefault = element({ effortOption: "" });
  const component = {
    querySelector: (selector) => ({ ".select-menu": menu, ".select-trigger": trigger })[selector],
    querySelectorAll: () => [model, custom],
    contains: (target) => [trigger, menu, model, custom].includes(target),
  };
  const root = {
    querySelector: (selector) => ({
      "#model-select": component, "#model-select-trigger": trigger, "#custom-model-input": customInput,
    })[selector],
    querySelectorAll: (selector) => selector === "[data-effort-option]" ? [modelDefault, low] : [],
  };
  const events = new Map();
  const document = {
    documentElement: { clientHeight: 460 },
    getElementById: (id) => ({ app: root, "model-select": component })[id],
    addEventListener: (type, callback) => events.set(type, callback),
  };
  const ui = vm.runInNewContext(loadUiSource() + `
    state.settingsOpen = true;
    state.data = { models: [
      { id: "deep-id", model: "deep", displayName: "Deep", isDefault: true,
        supportedReasoningEfforts: ["low", "high"] },
      { id: "quick-id", model: "quick", displayName: "Quick", description: "Fast",
        supportedReasoningEfforts: ["low"] },
    ] };
    state.formModel = "deep-id";
    state.formEffort = "high";
    bindSettingsEvents(root);
    bindModelMenuDismissal();
    ({ state, renderSettingsTab });
  `, { navigator: { language: "en" }, App: class {}, root, document,
    window: { addEventListener: (type, callback) => events.set(type, callback) } });
  const html = ui.renderSettingsTab();
  assert.doesNotMatch(html, /<select\b|<datalist\b/i);
  assert.match(html, /class="settings-drawer-grid"/);
  assert.match(html, /class="custom-select"/);
  assert.match(html, /class="select-menu"[^>]* hidden/);
  assert.match(html, /id="model-select-value">Deep</);
  assert.match(html, /Deep <span class="model-star">★/);
  assert.match(html, /quick · Fast/);
  assert.match(html, /\(Codex Default\)/);
  assert.match(html, /class="effort-pills"/);
  assert.match(html, /data-effort-option="high"\s+aria-pressed="true"/);

  trigger.click();
  assert.equal(menu.hidden, false);
  assert.equal(trigger["aria-expanded"], "true");
  assert.deepEqual(menu.style, { left: "24px", width: "300px", top: "auto", bottom: "214px", maxHeight: "230px" });
  document.documentElement.clientHeight = 800;
  events.get("resize")();
  assert.equal(menu.style.top, "284px");
  assert.equal(menu.style.bottom, "auto");
  events.get("click")({ target: trigger });
  assert.equal(menu.hidden, false);
  events.get("click")({ target: {} });
  assert.equal(menu.hidden, true);
  trigger.click();
  let handled = false;
  events.get("keydown")({ key: "Escape", preventDefault() { handled = true; } });
  assert.equal(menu.hidden, true);
  assert.equal(trigger["aria-expanded"], "false");
  assert.equal(trigger.focused, true);
  assert.equal(handled, true);

  trigger.click();
  model.click();
  assert.equal(menu.hidden, true);
  assert.equal(ui.state.formModel, "quick");
  assert.equal(ui.state.formEffort, "");
  assert.equal(ui.state.settingsDirty, true);
  assert.match(root.innerHTML, /id="model-select-value">Quick</);
  assert.match(root.innerHTML, /data-effort-option=""\s+aria-pressed="true">\(Model Default\)/);
  assert.doesNotMatch(root.innerHTML, /data-effort-option="high"/);

  ui.state.settingsDirty = false;
  low.click();
  assert.equal(ui.state.formEffort, "low");
  assert.equal(ui.state.settingsDirty, true);
  assert.equal(low["aria-pressed"], "true");
  assert.equal(modelDefault["aria-pressed"], "false");

  custom.click();
  assert.equal(ui.state.formModel, "__custom__");
  assert.equal(ui.state.formEffort, "low", "keep a still supported effort");
  assert.match(root.innerHTML, /id="model-select-value">Custom\.\.\.</);
  assert.match(root.innerHTML, /id="custom-model-input"/);
  assert.equal(customInput.focused, true);
});

it("archives turn telemetry to JSONL on disk and returns compact snapshots by default with verbose opt-in", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-bridge-telemetry-"));
  try {
    const c = new CodexAppServerClient({ mode: "daemon", dataDir });
    c.transport = { connected: true, removeAllListeners() {}, close() {} };
    c.initialized = true;

    c._handleNotification("turn/started", {
      threadId: "thr_tel",
      turn: { id: "turn_tel", status: "inProgress" },
    });
    c._handleNotification("item/started", {
      threadId: "thr_tel",
      turnId: "turn_tel",
      item: { type: "commandExecution", id: "cmd_1", command: "npm test\n# extra multi-line detail" },
    });
    c._handleNotification("item/completed", {
      threadId: "thr_tel",
      turnId: "turn_tel",
      item: {
        type: "commandExecution",
        id: "cmd_1",
        command: "npm test\n# extra multi-line detail",
        cwd: "/tmp",
        status: "completed",
        exitCode: 0,
        aggregatedOutput: "x".repeat(2000),
      },
    });
    c._handleNotification("turn/diff/updated", {
      threadId: "thr_tel",
      turnId: "turn_tel",
      diff: "d".repeat(5000),
    });

    const activeCompact = c.getTurnSnapshot("thr_tel", "turn_tel");
    assert.equal(activeCompact.status, "inProgress");
    assert.equal(activeCompact.recentEvents, undefined);
    assert.equal(activeCompact.items, undefined);
    assert.ok(Array.isArray(activeCompact.recentActivity) && activeCompact.recentActivity.length > 0);
    assert.equal(activeCompact.diff.length, 3000);
    assert.equal(activeCompact.diffTruncated, true);
    assert.equal(activeCompact.itemSummary[0].command, "npm test");
    assert.equal(activeCompact.itemSummary[0].outputPreview, undefined);
    assert.ok(activeCompact.telemetryLogPath && fs.existsSync(activeCompact.telemetryLogPath));

    const verboseSnap = c.getTurnSnapshot("thr_tel", "turn_tel", { verbose: true });
    assert.ok(Array.isArray(verboseSnap.items) && verboseSnap.items[0].outputPreview.length === 1500);
    assert.ok(Array.isArray(verboseSnap.recentEvents) && verboseSnap.recentEvents.length >= 3);
    assert.equal(verboseSnap.diff.length, 5000);

    c._handleNotification("turn/completed", {
      threadId: "thr_tel",
      turn: {
        id: "turn_tel",
        status: "completed",
        items: [{ type: "agentMessage", id: "m1", text: "All tests passed." }],
      },
    });
    const doneCompact = c.getTurnSnapshot("thr_tel", "turn_tel");
    assert.equal(doneCompact.status, "completed");
    assert.equal(doneCompact.assistantText, "All tests passed.");
    assert.equal(doneCompact.recentActivity, undefined);
    assert.equal(doneCompact.recentEvents, undefined);

    const logLines = fs.readFileSync(doneCompact.telemetryLogPath, "utf8").trim().split("\n");
    assert.ok(logLines.length >= 4);
    assert.ok(logLines.some((l) => l.includes("turn/diff/updated")));
    assert.ok(logLines.some((l) => l.includes("turn/completed")));
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

it("groups threads into a two-level Project -> Task hierarchy and updates only the list region during search", () => {
  const ui = loadUiSource();
  const sandbox = { navigator: { language: "zh-CN" }, App: class {}, renderMarkdown };
  const { groups, html } = vm.runInNewContext(ui + `
    state.data = {
      threads: [
        { id: "t1", name: "Task A", cwd: "/Users/me/dev/alpha", updatedAt: 200 },
        { id: "t2", name: "Task B", cwd: "/Users/me/dev/beta", updatedAt: 300 },
        { id: "t3", name: "Task C", cwd: "/Users/me/dev/alpha", updatedAt: 100 },
      ],
      nextCursor: "cur_2",
    };
    initDefaultExpanded(state.data.threads);
    const groups = groupThreadsByProject(state.data.threads);
    const html = renderThreadsTab();
    ({ groups, html });
  `, sandbox);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].name, "beta");
  assert.equal(groups[1].name, "alpha");
  assert.equal(groups[1].threads.length, 2);
  assert.match(html, /id="threads-list-region"/);
  assert.match(html, /data-toggle-project=/);
  assert.match(html, /data-open-project="\/Users\/me\/dev\/alpha"/);
  assert.match(html, /id="load-more-btn"/);
  assert.match(ui, /compositionstart/);
  assert.match(ui, /compositionend/);
});

it("returns session-wide reader stats and lightweight item metadata with a twenty-turn UI window", async () => {
  const thread = {
    id: "reader",
    turns: [{
      id: "first", startedAt: 100, completedAt: 102, durationMs: 2000,
      items: [
        { type: "commandExecution", command: "cat app.js", commandActions: [{ type: "search" }],
          aggregatedOutput: "one\r\ntwo\n\n", startedAtMs: 100000, completedAtMs: 100152 },
        { type: "fileChange", changes: [{ path: "app.js" }] },
        { type: "collabAgentToolCall", tool: "spawnAgent", status: "completed", agentName: "reviewer", prompt: "Review changes" },
        { type: "webSearch", query: "Markdown" },
        { type: "mcpToolCall", server: "mock", tool: "lookup" },
      ],
    }, ...Array.from({ length: 20 }, (_, i) => ({ id: `next-${i}` })),
    { id: "last", startedAt: 105, completedAt: 110, durationMs: 5000, items: [
      { type: "commandExecution", command: "rg title" },
      { type: "commandExecution", command: "head app.js" },
    ] }],
  };
  const client = { request: async () => ({ thread }) };
  const summary = await executeTool(client, "codex_read_thread", { threadId: thread.id, lastTurns: 30 });
  assert.deepEqual(summary.data.stats, {
    turnCount: 22, toolCallCount: 7, commandCount: 3, fileChangeCount: 1,
    firstStartedAt: 100, lastCompletedAt: 110,
  });
  const first = summary.data.turns[0];
  assert.deepEqual([first.startedAt, first.completedAt, first.durationMs], [100, 102, 2000]);
  const [command, , collab, web] = first.items;
  assert.deepEqual([command.actionKind, command.outputLines, command.startedAtMs, command.completedAtMs], ["search", 3, 100000, 100152]);
  assert.deepEqual([collab.tool, collab.status, collab.agentName, collab.prompt], ["spawnAgent", "completed", "reviewer", "Review changes"]);
  assert.equal(web.query, "Markdown");
  assert.equal(summarizeItem({ type: "commandExecution", command: "npm test" }).actionKind, "command");
  const uiRead = await executeTool(client, "codex_ui_thread_action", { action: "read", threadId: thread.id });
  assert.deepEqual(uiRead.structuredContent.stats, summary.data.stats);
  assert.equal(uiRead.data.turns.length, 20);
  assert.equal(uiRead.data.turns[0].startedAt, null);
  assert.deepEqual(uiRead.data.turns.at(-1).items.map((item) => [item.actionKind, item.outputLines]), [["search", 0], ["read", 0]]);
  const empty = await executeTool({ request: async () => ({ thread: {} }) }, "codex_read_thread", { threadId: "empty" });
  assert.deepEqual(empty.data.stats, {
    turnCount: 0, toolCallCount: 0, commandCount: 0, fileChangeCount: 0,
    firstStartedAt: null, lastCompletedAt: null,
  });
});

it("requests updated order and deduplicates thread/list rollouts in the list and overview tools", async () => {
  const list = {
    nextCursor: "next-page",
    data: [
      { id: "rollover", name: "Old rollout", updatedAt: "9", isLoaded: true, activeTurnId: "turn-old" },
      { id: "tied", name: "Idle rollout", createdAt: 30 },
      { id: "rollover", name: "New rollout", updatedAt: "20" },
      { id: "tied", name: "Active rollout", updatedAt: 30, status: { type: "active" } },
      { id: "tied", name: "Later active rollout", updatedAt: 30, status: "running" },
      { id: "zero", name: "Explicit zero", updatedAt: 0, createdAt: 100 },
      { id: "zero", name: "Newer by creation time", createdAt: 1 },
      { id: "loaded", name: "First fresh rollout", updatedAt: 50 },
      { id: "loaded", name: "Stale loaded rollout", updatedAt: 40, isLoaded: true },
      { id: "loaded", name: "Fresh loaded rollout", updatedAt: 50, isLoaded: true },
    ],
  };
  const sortKeys = [];
  const client = {
    ensureConnected: async () => {},
    getDaemonVersion: async () => null,
    getPendingApprovals: () => [],
    request: async (method, params) => {
      if (method === "thread/list") {
        sortKeys.push(params.sortKey);
        return list;
      }
      if (method === "thread/loaded/list") return { data: ["tied"] };
      return {};
    },
    threads: new Map(),
  };

  const expectedNames = ["New rollout", "Active rollout", "Newer by creation time", "Fresh loaded rollout"];
  const { data } = await executeTool(client, "codex_list_threads");
  assert.deepEqual(data.data.map((thread) => thread.name), expectedNames);
  assert.equal(data.nextCursor, list.nextCursor);

  for (const tool of ["codex_ui_overview", "codex_control_center"]) {
    const { structuredContent: overview } = await executeTool(client, tool);
    assert.deepEqual(overview.threads.map((thread) => thread.name), expectedNames);
    assert.equal(overview.threads[0].updatedAt, "20");
    assert.equal(overview.threads[0].isLoaded, true);
    assert.equal(overview.threads[0].activeTurnId, "turn-old");
    assert.equal(overview.threads[1].isLoaded, true);
    assert.equal(overview.nextCursor, list.nextCursor);
  }
  assert.deepEqual(sortKeys, ["updated_at", "updated_at", "updated_at"]);
});

it("renders Timeline newest first without mutating the thread list", () => {
  const threads = [
    { id: "newer-created", cwd: "/project", createdAt: 40, updatedAt: 41 },
    { id: "explicit-zero", cwd: "/other", createdAt: 60, updatedAt: 0 },
    { id: "created-fallback", cwd: "/project", createdAt: 45, updatedAt: null },
    { id: "recently-updated", cwd: "/project", createdAt: 1, updatedAt: "50" },
  ];
  const originalIds = threads.map((thread) => thread.id);
  const { flat, grouped } = vm.runInNewContext(loadUiSource() + `
    state.data = { threads };
    state.viewMode = "flat";
    const flat = renderThreadsListContent();
    state.viewMode = "grouped";
    initDefaultExpanded(threads);
    ({ flat, grouped: renderThreadsListContent() });
  `, { navigator: { language: "en" }, App: class {}, renderMarkdown, threads });
  const rowIds = (html) => [...html.matchAll(/data-inspect="([^"]+)"/g)].map((match) => match[1]);
  const expected = ["recently-updated", "created-fallback", "newer-created", "explicit-zero"];
  assert.deepEqual(rowIds(flat), expected);
  assert.deepEqual(rowIds(grouped), expected);
  assert.deepEqual(threads.map((thread) => thread.id), originalIds);
});

it("deduplicates overview replacements and appended pages without overwriting newer rollouts", () => {
  const { applyOverview, state } = vm.runInNewContext(loadUiSource() + `
    render = renderSilentOverview = schedulePoll = () => {};
    ({ applyOverview, state });
  `, { navigator: { language: "en" }, App: class {}, renderMarkdown });
  const rows = () => Array.from(state.data.threads, ({ id, name, isLoaded, activeTurnId }) =>
    [id, name, isLoaded, activeTurnId]);

  const old = { id: "a", name: "Old", updatedAt: 9, isLoaded: true, activeTurnId: "turn-old" };
  const current = { id: "a", name: "Current", updatedAt: "20", activeTurnId: "turn-current" };
  const other = { id: "b", name: "Other", createdAt: 10, isLoaded: true };
  applyOverview({ threads: [old, other, current], nextCursor: "page-2" });
  assert.deepEqual(rows(), [
    ["a", "Current", true, "turn-current"],
    ["b", "Other", true, undefined],
  ]);

  applyOverview({ threads: [
    old,
    { id: "b", name: "Updated", updatedAt: 11, activeTurnId: "turn-next" },
    { id: "c", name: "New to the list", createdAt: 3 },
    { id: "c", name: "Stale duplicate", createdAt: 2, isLoaded: true, activeTurnId: "turn-c" },
  ], nextCursor: "page-3" }, { append: true });
  assert.deepEqual(rows(), [
    ["a", "Current", true, "turn-current"],
    ["b", "Updated", true, "turn-next"],
    ["c", "New to the list", true, "turn-c"],
  ]);
  assert.equal(state.data.nextCursor, "page-3");

  applyOverview({ threads: [current, old] }, { silent: true });
  assert.deepEqual(rows(), [["a", "Current", true, "turn-current"]]);
});

it("renders escaped Markdown blocks and inlines and only accepts HTTP(S) links", () => {
  const html = renderMarkdown([
    "# Heading", "#### Detail", "", "- first", "  * nested", "- second", "", "1. one", "2. two", "",
    "> quote", "> next", "", "**bold** and *italic*", "new line with `**code**`", "", "```js",
    "**literal** <script>alert(1)</script>", "```", "", "<script>alert(1)</script>",
    "[blocked](javascript:alert%281%29) [encoded](java&#115;cript:alert%281%29) [relative](//bad.test)",
    '[safe](https://example.com/?a=1&b="x")',
  ].join("\n"));
  assert.match(html, /<h1>Heading<\/h1>\s*<h4>Detail<\/h4>/);
  assert.match(html, /<ul><li>first<ul><li>nested<\/li><\/ul><\/li><li>second<\/li><\/ul>/);
  assert.match(html, /<ol><li>one<\/li><li>two<\/li><\/ol>/);
  assert.match(html, /<blockquote>quote<br>next<\/blockquote>/);
  assert.match(html, /<strong>bold<\/strong> and <em>italic<\/em><br>new line with <code>\*\*code\*\*<\/code>/);
  assert.match(html, /<pre class="md-code"><code>\*\*literal\*\* &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/code><\/pre>/);
  assert.doesNotMatch(html, /<script|href="(?:javascript:|java&|\/\/)/i);
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.match(html, /href="https:\/\/example.com\/\?a=1&amp;b=&quot;x&quot;" target="_blank" rel="noopener noreferrer"/);
  assert.equal(renderMarkdown(""), "");
});

it("renders reader turns with separated Markdown replies, expandable steps and long prompts", () => {
  const html = vm.runInNewContext(loadUiSource() + `
    state.data = { threads: [{ id: "reader", cwd: "/Users/me/dev/alpha", name: "Thread" }] };
    state.inspectedThreadId = "reader";
    state.inspectedDetail = { turns: [
      { id: "one", status: "completed", durationMs: 12000, items: [
        { type: "userMessage", text: "Prompt\\n".repeat(11) },
        { type: "reasoning", summary: ["Reason"] },
        { type: "commandExecution", command: "rg title", outputPreview: "<result>", outputLines: 12, durationMs: 152, actionKind: "search" },
        { type: "fileChange", changes: [{ path: "app.js" }] },
        { type: "agentMessage", phase: "commentary", text: "Working" },
        { type: "agentMessage", phase: "final_answer", text: "**Final**\\nsecond line" },
      ] },
      { id: "two", status: "completed", items: [
        { type: "webSearch", query: "Docs" },
        { type: "agentMessage", text: "# Legacy final" },
      ] },
    ] };
    renderThreadsTab();
  `, { navigator: { language: "zh-CN" }, App: class {}, renderMarkdown });
  assert.match(html, /id="threads-list-region"[\s\S]*<\/aside>\s*<section[^>]*id="threads-reader"/);
  assert.doesNotMatch(html.slice(0, html.indexOf("</aside>")), /final-answer|execution-steps/);
  assert.match(html, /class="prompt-toggle"[^>]*>.*展开完整内容/);
  assert.match(html, /data-reader-fold="one:execution">/);
  assert.match(html, /执行过程 · 4 步 · 1 个命令 · ⏱ 12s/);
  assert.match(html, /class="execution-steps">[\s\S]*推理[\s\S]*rg title[\s\S]*152ms · 12 行[\s\S]*&lt;result&gt;[\s\S]*app\.js[\s\S]*Working[\s\S]*<\/details>\s*<div class="md final-answer"><p><strong>Final<\/strong><br>second line/);
  assert.match(html, /data-reader-fold="two:execution" open/);
  assert.match(html, /class="md final-answer"><h1>Legacy final<\/h1>/);
});

it("ignores stale details when switching conversations or closing the reader", async () => {
  const pending = new Map();
  const result = vm.runInNewContext(loadUiSource() + `
    renderReaderRegion = () => {};
    (async () => {
      const first = inspectThread("first");
      const second = inspectThread("second");
      pending.get("second")({ structuredContent: { thread: { id: "second" } } });
      await second;
      pending.get("first")({ structuredContent: { thread: { id: "first" } } });
      await first;
      const current = state.inspectedDetail.thread.id;
      const third = inspectThread("third");
      closeReader();
      pending.get("third")({ structuredContent: { thread: { id: "third" } } });
      await third;
      return [current, state.inspectedThreadId, state.inspectedDetail].join("|");
    })();
  `, {
    navigator: { language: "en" }, renderMarkdown, pending,
    App: class {
      callServerTool({ arguments: { threadId } }) {
        return new Promise((resolve) => pending.set(threadId, resolve));
      }
    },
    document: { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null },
  });
  assert.equal(await result, "second||");
});

it("waits for Chinese IME composition and updates only the list region", () => {
  const events = new Map();
  let listUpdates = 0;
  const input = { addEventListener: (type, callback) => events.set(type, callback) };
  const region = {
    querySelectorAll: () => [], querySelector: () => null,
    set innerHTML(html) {
      listUpdates++;
      assert.match(html, /中文任务/);
      assert.doesNotMatch(html, /Other task/);
    },
  };
  const root = {
    querySelector: (selector) => ({ "#search-input": input, "#threads-list-region": region })[selector],
    querySelectorAll: () => [],
  };
  vm.runInNewContext(loadUiSource() + `
    state.viewMode = "flat";
    state.data = { threads: [{ id: "ch", name: "中文任务" }, { id: "en", name: "Other task" }] };
    bindEvents(root);
  `, {
    navigator: { language: "zh-CN" }, App: class {}, renderMarkdown, root,
    document: { getElementById: (id) => {
      assert.equal(id, "threads-list-region");
      return region;
    } },
  });
  events.get("compositionstart")();
  events.get("input")({ target: { value: "zhong" }, isComposing: true });
  assert.equal(listUpdates, 0);
  events.get("compositionend")({ target: { value: "中文" } });
  assert.equal(listUpdates, 1);
});

it("honors initialTab once as a drawer hint without changing the workspace", () => {
  const run = (initialTab) => vm.runInNewContext(loadUiSource() + `
    render = renderSilentOverview = schedulePoll = () => {};
    applyOverview({ initialTab, config: { model: "model-id" } }, { silent: true });
    const first = [state.settingsOpen, state.approvalsOpen, state.formCustomModel];
    applyOverview({ initialTab: initialTab === "settings" ? "approvals" : "settings" });
    [first, [state.settingsOpen, state.approvalsOpen]];
  `, { navigator: { language: "en" }, App: class {}, renderMarkdown, initialTab });
  assert.deepEqual(JSON.parse(JSON.stringify(run("settings"))), [[true, false, "model-id"], [true, false]]);
  assert.deepEqual(JSON.parse(JSON.stringify(run("approvals"))), [[false, true, "model-id"], [false, true]]);
  assert.deepEqual(JSON.parse(JSON.stringify(run(undefined))), [[false, false, "model-id"], [false, false]]);
});

it("silently refreshes the unified workspace without resetting search, reader or drawers", async () => {
  const events = new Map();
  const inputEvents = new Map();
  const timers = new Map();
  const calls = [];
  let now = 10000;
  let timerId = 0;
  const fullRenders = [];
  let readerHeight = 500;
  const thread = { id: "thread", name: "中文任务", updatedAt: 1, status: { type: "idle" } };
  let overview = { connected: true, threads: [thread], pendingApprovals: [], nextCursor: "page-2",
    rateLimits: { rateLimits: { primary: { usedPercent: 25 } } } };
  let unblock;
  const search = { value: "", addEventListener: (type, cb) => inputEvents.set(type, cb) };
  const list = {
    scrollTop: 110,
    querySelector: () => null, querySelectorAll: () => [],
    set innerHTML(_html) { this.scrollTop = 0; },
  };
  let scroll = { scrollTop: 395, scrollHeight: readerHeight, clientHeight: 100 };
  const reader = {
    dataset: { thread: thread.id }, contains: () => false,
    querySelector: (selector) => selector === "#reader-scroll" ? scroll : null,
    querySelectorAll: () => [],
    closest: () => ({ classList: { toggle() {} } }),
    set innerHTML(_html) { scroll = { scrollTop: 0, scrollHeight: readerHeight, clientHeight: 100 }; },
  };
  const toggle = () => ({
    caret: {},
    classList: { toggle() {} },
    querySelector(selector) { return selector === ".toggle-caret" ? this.caret : null; },
    addEventListener(type, cb) { this[type] = cb; },
    setAttribute(name, value) { this[name] = value; },
  });
  const settingsToggle = toggle();
  const approvalsToggle = toggle();
  const modelTrigger = {
    getBoundingClientRect: () => ({ left: 10, width: 230, top: 100, bottom: 128 }),
    addEventListener(type, cb) { this[type] = cb; },
    setAttribute(name, value) { this[name] = value; },
  };
  const settingsMenu = { hidden: true, scrollHeight: 300, style: {} };
  const modelSelect = {
    querySelector: (selector) => ({ ".select-menu": settingsMenu, ".select-trigger": modelTrigger })[selector],
    querySelectorAll: () => [],
  };
  const settingsDrawer = {
    querySelector: (selector) => selector === "#model-select" ? modelSelect : null,
    querySelectorAll: () => [],
    set innerHTML(html) {
      this.html = html;
      settingsMenu.hidden = true;
    },
  };
  const field = (epoch) => ({ name: "answer", value: "", form: { dataset: { epoch, requestId: "1" } } });
  let input;
  let approvalRenders = 0;
  const approvalsDrawer = {
    contains: (element) => input != null && element === input,
    querySelectorAll: (selector) => selector === "[data-answer-form] input" && input ? [input] : [],
    replaceChildren() { input = undefined; },
    set innerHTML(html) {
      approvalRenders++;
      assert.match(html, /Continue\?/);
      input = field(String(overview.pendingApprovals[0].epoch));
    },
  };
  const root = {
    set innerHTML(html) { fullRenders.push(html); },
    querySelectorAll: () => [],
    querySelector: (selector) => nodes[selector.slice(1)] ?? null,
  };
  const nodes = {
    app: root, "home-drawers": {}, "settings-drawer": settingsDrawer, "approvals-drawer": approvalsDrawer,
    "toggle-settings-btn": settingsToggle, "toggle-approvals-btn": approvalsToggle,
    "search-input": search, "threads-list-region": list, "threads-reader": reader,
    "bridge-subtitle": {}, "connection-status": {}, "connection-text": {},
    "thread-count": {}, "approval-count": {}, "overview-error": {},
    "quota-summary": {}, "quota-region": {}, "model-select": modelSelect,
  };
  const document = {
    hidden: false, visibilityState: "visible", activeElement: search, documentElement: { clientHeight: 600 },
    addEventListener: (type, cb) => events.set(type, cb),
    getElementById: (id) => id === "reader-scroll" ? scroll : nodes[id] ?? null,
  };
  const ui = vm.runInNewContext(loadUiSource() + `
    ({ boot, state, refresh, setReader: () => { state.inspectedThreadId = "thread"; } })
  `, {
    navigator: { language: "en" }, renderMarkdown, document,
    window: { addEventListener: (type, cb) => events.set(type, cb) },
    Date: class extends Date { static now() { return now; } },
    setTimeout: (cb, delay) => { timers.set(++timerId, { cb, delay }); return timerId; },
    clearTimeout: (id) => timers.delete(id),
    App: class {
      async connect() { this.ontoolresult({ structuredContent: overview }); }
      getHostContext() { return {}; }
      async callServerTool({ name, arguments: args }) {
        calls.push([name, args]);
        if (name === "codex_ui_overview" && unblock) await unblock;
        if (name === "codex_ui_thread_action") readerHeight += 150;
        return { structuredContent: name === "codex_ui_overview" ? overview :
          { thread: overview.threads[0], turns: [] } };
      }
    },
  });

  await ui.boot();
  assert.equal(calls.length, 1, "boot fetches even after receiving cached host data");
  assert.deepEqual([...timers.values()].map((timer) => timer.delay), [15000]);
  const rendersAtBoot = fullRenders.length;
  assert.match(fullRenders[0], /id="workspace-content"><div class="empty">Connecting/);
  const html = fullRenders.at(-1);
  assert.doesNotMatch(html, /\b(?:tabs|tab-btn)\b|data-tab=/);
  assert.match(html, /class="shell shell-threads"/);
  assert.match(html, /id="workspace-content"><div class="threads-layout"/);
  assert.match(html, /id="thread-count"[^>]*>1\+</);
  assert.match(html, /id="toggle-settings-btn"[^>]*\saria-expanded="false"/);
  assert.match(html, /id="quota-summary"[^>]*>.*75%/);
  assert.match(html, /id="settings-drawer"[^>]* hidden>/);
  assert.match(html, /id="toggle-approvals-btn"[^>]*\saria-expanded="false" hidden>/);
  assert.match(html, /id="approvals-drawer"[^>]* hidden>/);
  assert.equal(settingsDrawer.hidden, true);
  assert.equal(approvalsDrawer.hidden, true);
  assert.equal(approvalsToggle.hidden, true);
  assert.equal(nodes["home-drawers"].hidden, true);
  assert.equal(nodes["quota-summary"].hidden, false);
  ui.setReader();
  search.value = "拼";
  inputEvents.get("compositionstart")();
  inputEvents.get("input")({ target: search, isComposing: true });

  await events.get("focus")();
  await events.get("visibilitychange")();
  assert.equal(calls.length, 1, "cooldown deduplicates foreground events");

  document.hidden = true;
  document.visibilityState = "hidden";
  await events.get("visibilitychange")();
  assert.equal(timers.size, 0);
  now += 3000;
  await events.get("pageshow")();
  assert.equal(calls.length, 1, "hidden plugin does not refresh");

  overview = { ...overview, threads: [{ ...thread, status: { type: "active" } }] };
  document.hidden = false;
  document.visibilityState = "visible";
  let resolve;
  unblock = new Promise((done) => { resolve = done; });
  const foreground = events.get("visibilitychange")();
  assert.equal(ui.state.busy, false);
  await events.get("focus")();
  assert.equal(calls.length, 2, "foreground events do not overlap requests");
  resolve();
  await foreground;
  unblock = null;
  assert.equal(calls[2][0], "codex_ui_thread_action");
  assert.equal(calls[2][1].threadId, thread.id);
  assert.equal(scroll.scrollTop, 550, "reader near the bottom stays at the bottom");
  assert.equal(list.scrollTop, 110);
  assert.equal(fullRenders.length, rendersAtBoot, "silent refresh never replaces the search node");
  assert.equal(document.activeElement, search);
  assert.equal(search.value, "拼");
  assert.equal(ui.state.search, "", "refresh did not prematurely commit IME input");
  assert.deepEqual([...timers.values()].map((timer) => timer.delay), [5000]);

  scroll.scrollTop = 125;
  now += 5000;
  const [id, timer] = [...timers.entries()][0];
  timers.delete(id);
  await timer.cb();
  assert.equal(calls.length, 5, "poll reloads details while the thread stays active");
  assert.equal(scroll.scrollTop, 125, "reading above the bottom keeps the current position");
  overview = { ...overview, threads: [thread] };
  now += 3000;
  await events.get("focus")();
  assert.equal(calls.length, 7);
  overview = { ...overview, threads: [{ ...thread, updatedAt: 2 }] };
  now += 3000;
  await events.get("focus")();
  assert.equal(calls.length, 9, "updatedAt alone refreshes the idle reader");
  now += 3000;
  await events.get("focus")();
  assert.equal(calls.length, 10, "unchanged idle reader does not refetch");
  await ui.refresh({ silent: true, forceReader: true });
  assert.equal(calls.length, 12, "forceReader refetches unchanged details");

  settingsToggle.click();
  assert.equal(settingsDrawer.hidden, false);
  assert.equal(settingsToggle["aria-expanded"], "true");
  assert.equal(settingsToggle.caret.textContent, "▴");
  assert.match(settingsDrawer.html, /id="model-select"/);
  settingsToggle.click();
  assert.equal(settingsDrawer.hidden, true);
  assert.equal(settingsToggle["aria-expanded"], "false");
  settingsToggle.click();
  modelTrigger.click();
  assert.equal(settingsMenu.hidden, false);
  ui.state.formModel = "__custom__";
  ui.state.formCustomModel = "unsaved-model";
  ui.state.formEffort = "high";
  const approval = {
    id: 1, epoch: 2, method: "item/tool/requestUserInput",
    params: { questions: [{ id: "answer", question: "Continue?" }] },
  };
  overview = { ...overview, config: { model: "saved-model" }, pendingApprovals: [approval],
    rateLimits: { primary: { usedPercent: 60 } }, threads: [{ ...thread, updatedAt: 3 }] };
  now += 3000;
  await events.get("focus")();
  assert.equal(calls.at(-1)[0], "codex_ui_thread_action", "the reader still refreshes with both drawers open");
  assert.equal(fullRenders.length, rendersAtBoot, "drawer toggles and silent refresh leave the workspace mounted");
  assert.equal(settingsMenu.hidden, false, "silent refresh leaves the open menu alone");
  assert.equal(ui.state.formCustomModel, "unsaved-model");
  assert.equal(ui.state.formEffort, "high");
  assert.match(nodes["quota-region"].innerHTML, /40%/);
  assert.match(nodes["quota-summary"].innerHTML, /var\(--warn\).*40%/);
  assert.equal(approvalsToggle.hidden, false);
  assert.equal(approvalsDrawer.hidden, false, "the first approval opens the drawer");
  assert.equal(approvalsToggle["aria-expanded"], "true");
  assert.equal(approvalsToggle.caret.textContent, "▴");
  assert.equal(nodes["approval-count"].textContent, 1);
  assert.deepEqual([...timers.values()].map((timer) => timer.delay), [5000]);

  assert.equal(approvalRenders, 1);
  input.value = "未提交";
  const focusedInput = input;
  document.activeElement = input;
  now += 3000;
  await events.get("focus")();
  assert.equal(approvalRenders, 1, "focused approval inputs are left untouched");
  assert.equal(input, focusedInput);
  assert.equal(input.value, "未提交");
  document.activeElement = null;
  now += 3000;
  await events.get("focus")();
  assert.equal(approvalRenders, 2);
  assert.equal(input.value, "未提交", "draft survives losing focus");
  overview = { ...overview, pendingApprovals: [{ ...approval, epoch: 3 }] };
  now += 3000;
  await events.get("focus")();
  assert.equal(input.value, "", "an ID reused in a new epoch does not inherit a draft");

  approvalsToggle.click();
  assert.equal(approvalsDrawer.hidden, true);
  assert.equal(approvalsToggle.hidden, false);
  assert.equal(approvalsToggle["aria-expanded"], "false");
  await ui.refresh({ silent: true });
  assert.equal(approvalsDrawer.hidden, true, "polling does not reopen a manually closed queue");
  approvalsToggle.click();
  assert.equal(approvalsDrawer.hidden, false);
  input.value = "stale draft";
  overview = { ...overview, pendingApprovals: [] };
  await ui.refresh({ silent: true });
  assert.equal(approvalsToggle.hidden, true);
  assert.equal(approvalsDrawer.hidden, true);
  assert.equal(ui.state.approvalsOpen, false);
  overview = { ...overview, pendingApprovals: [{ ...approval, epoch: 3 }] };
  await ui.refresh({ silent: true });
  assert.equal(approvalsDrawer.hidden, false, "a new queue opens automatically again");
  assert.equal(input.value, "", "an empty queue discards old drafts");

  ui.state.settingsDirty = true;
  settingsToggle.click();
  assert.equal(settingsMenu.hidden, true);
  await ui.refresh({ silent: true });
  assert.equal(ui.state.formCustomModel, "unsaved-model", "dirty settings survive while the drawer is closed");
  assert.equal(fullRenders.length, rendersAtBoot);
});

it("uses fast paginated summary turns and lazy readTurnItems for UI reader without duplicating JSON text", async () => {
  const calls = [];
  const fullTurns = Array.from({ length: 18 }, (_, i) => ({
    id: `turn_${i + 1}`,
    status: "completed",
    startedAt: 1000 + i * 10,
    completedAt: 1005 + i * 10,
    durationMs: 5000,
    items: [
      { type: "userMessage", id: `u_${i + 1}`, content: [{ type: "text", text: `Prompt ${i + 1}` }] },
      { type: "commandExecution", id: `c_${i + 1}`, command: "npm test", status: "completed", exitCode: 0, aggregatedOutput: "z".repeat(2000) },
      { type: "agentMessage", id: `a_${i + 1}`, phase: "final_answer", text: `Answer ${i + 1}` },
    ],
  }));
  const client = {
    request: async (method, params) => {
      calls.push([method, params]);
      if (method === "thread/read") {
        assert.equal(params.includeTurns, false, "UI read must not call thread/read(includeTurns: true)");
        return { thread: { id: "big_thr", name: "Big Thread", cwd: "/tmp/big" } };
      }
      if (method === "thread/turns/list") {
        assert.equal(params.itemsView, "summary");
        const desc = [...fullTurns].reverse();
        const offset = params.cursor ? Number(params.cursor) : 0;
        const limit = params.limit ?? 15;
        const page = desc.slice(offset, offset + limit).map((turn) => ({
          ...turn,
          itemsView: "summary",
          items: [turn.items[0], turn.items[2]],
        }));
        const nextOffset = offset + page.length;
        return { data: page, nextCursor: nextOffset < desc.length ? String(nextOffset) : null };
      }
      if (method === "thread/items/list") {
        const turn = fullTurns.find((t) => t.id === params.turnId);
        return {
          data: (turn?.items || []).map((item) => ({
            turnId: turn.id,
            item,
            startedAtMs: 1000,
            completedAtMs: 1200,
          })),
          nextCursor: null,
        };
      }
      throw new Error(`Unexpected RPC: ${method}`);
    },
  };

  const page1 = await executeTool(client, "codex_ui_thread_action", { action: "read", threadId: "big_thr" });
  assert.equal(page1.text, "ok", "app-only response must not duplicate multi-MB JSON into text");
  assert.equal(page1.data.paginated, true);
  assert.equal(page1.data.turns.length, 15);
  assert.equal(page1.data.turns[0].id, "turn_4", "turns are reversed to chronological order");
  assert.equal(page1.data.turns.at(-1).id, "turn_18");
  assert.equal(page1.data.turns[0].itemsView, "summary");
  assert.equal(page1.data.turnsNextCursor, "15");
  assert.equal(page1.data.stats.hasMoreTurns, true);
  assert.equal(page1.data.stats.toolCallCount, undefined, "summary page omits misleading 0 tool count");

  const page2 = await executeTool(client, "codex_ui_thread_action", {
    action: "read",
    threadId: "big_thr",
    cursor: page1.data.turnsNextCursor,
  });
  assert.equal(page2.data.turns.length, 3);
  assert.deepEqual(page2.data.turns.map((t) => t.id), ["turn_1", "turn_2", "turn_3"]);
  assert.equal(page2.data.turnsNextCursor, null);

  const hydrated = await executeTool(client, "codex_ui_thread_action", {
    action: "readTurnItems",
    threadId: "big_thr",
    turnId: "turn_18",
  });
  assert.equal(hydrated.text, "ok");
  assert.equal(hydrated.data.items.length, 3);
  const cmd = hydrated.data.items.find((it) => it.type === "commandExecution");
  assert.equal(cmd.outputPreview.length, 800, "UI item outputPreview is capped at 800 chars");
  assert.equal(cmd.startedAtMs, 1000);
  assert.equal(cmd.completedAtMs, 1200);
});

it("resets a wedged Codex transport after two consecutive RPC timeouts", async () => {
  let closed = 0;
  const c = new CodexAppServerClient({ mode: "daemon", requestTimeoutMs: 25 });
  c.transport = {
    connected: true,
    send() {},
    close() {
      this.connected = false;
      closed += 1;
    },
  };
  c.initialized = true;

  await assert.rejects(() => c._rawRequest("thread/list", {}), /timed out after 25ms/);
  assert.equal(closed, 0, "single timeout keeps transport open");
  assert.equal(c.initialized, true);

  await assert.rejects(() => c._rawRequest("thread/list", {}), /timed out after 25ms/);
  assert.equal(closed, 1, "second consecutive timeout recycles wedged transport");
  assert.equal(c.transport, null);
  assert.equal(c.initialized, false);
  assert.equal(c._consecutiveTimeouts, 0);
});

it("renders lazy turn execution blocks and Load Earlier Turns pagination in the reader UI", async () => {
  const toolCalls = [];
  const ui = vm.runInNewContext(loadUiSource() + `
    renderReaderRegion = () => {};
    state.data = { threads: [{ id: "thr_big", name: "Big", cwd: "/tmp/big" }] };
    state.inspectedThreadId = "thr_big";
    state.inspectedDetail = {
      thread: { id: "thr_big", name: "Big", cwd: "/tmp/big" },
      turnsNextCursor: "15",
      stats: { turnCount: 2, hasMoreTurns: true },
      turns: [
        {
          id: "t2", status: "completed", durationMs: 28000, itemsView: "summary",
          items: [
            { type: "userMessage", text: "Question 2" },
            { type: "agentMessage", phase: "final_answer", text: "Answer 2" },
          ],
        },
      ],
    };
    ({ state, renderReader, loadEarlierTurns, hydrateTurnItems });
  `, {
    navigator: { language: "zh-CN" },
    renderMarkdown,
    document: { getElementById: () => null },
    App: class {
      async callServerTool({ name, arguments: args }) {
        toolCalls.push([name, args]);
        if (args.action === "read" && args.cursor === "15") {
          return {
            structuredContent: {
              turnsNextCursor: null,
              turns: [{
                id: "t1", status: "completed", durationMs: 4000, itemsView: "summary",
                items: [
                  { type: "userMessage", text: "Question 1" },
                  { type: "agentMessage", phase: "final_answer", text: "Answer 1" },
                ],
              }],
            },
          };
        }
        if (args.action === "readTurnItems" && args.turnId === "t2") {
          return {
            structuredContent: {
              threadId: "thr_big",
              turnId: "t2",
              items: [
                { type: "userMessage", text: "Question 2" },
                { type: "commandExecution", id: "c1", command: "npm test", status: "completed", exitCode: 0, outputLines: 5, actionKind: "command" },
                { type: "agentMessage", phase: "final_answer", text: "Answer 2" },
              ],
              nextCursor: null,
            },
          };
        }
        throw new Error(`Unexpected call: ${name} ${JSON.stringify(args)}`);
      }
    },
  });

  const initialHtml = ui.renderReader();
  assert.match(initialHtml, /id="load-earlier-turns"[^>]*>加载更早的对话/);
  assert.match(initialHtml, /2\+ 次提问/);
  assert.match(initialHtml, /data-lazy-turn="t2"/);
  assert.match(initialHtml, /点击展开执行步骤/);

  await ui.hydrateTurnItems("thr_big", "t2");
  const hydratedHtml = ui.renderReader();
  assert.doesNotMatch(hydratedHtml, /data-lazy-turn="t2"/);
  assert.match(hydratedHtml, /执行过程 · 1 步 · 1 个命令 · ⏱ 28s/);
  assert.match(hydratedHtml, /npm test/);

  await ui.loadEarlierTurns();
  assert.deepEqual(Array.from(ui.state.inspectedDetail.turns, (t) => t.id), ["t1", "t2"]);
  assert.equal(ui.state.inspectedDetail.turnsNextCursor, null);
  const afterEarlierHtml = ui.renderReader();
  assert.doesNotMatch(afterEarlierHtml, /id="load-earlier-turns"/);
  assert.match(afterEarlierHtml, /Question 1[\s\S]*Question 2/);
  assert.equal(toolCalls.length, 2);
});
