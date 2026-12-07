import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const I18N = {
  en: {
    title: "Codex Bridge",
    subtitle: "Shared Daemon Control Center",
    connected: "Connected",
    disconnected: "Disconnected",
    refresh: "Refresh",
    tabThreads: "Projects & Tasks",
    tabApprovals: "Approvals",
    tabSettings: "Settings & Quota",
    searchPlaceholder: "Filter by project, task title, or ID...",
    viewGrouped: "By Project",
    viewFlat: "Timeline",
    showArchived: "Archived",
    activeOnly: "Active",
    includeSubagents: "Subagents",
    unassignedProject: "Other / Unassigned",
    tasksUnit: "tasks",
    subagentBadge: "subagent",
    loadMore: "Load More",
    loadingMore: "Loading...",
    loaded: "Loaded",
    running: "Running",
    inspect: "Inspect",
    hide: "Hide",
    compact: "Compact",
    interrupt: "Interrupt",
    archive: "Archive",
    unarchive: "Unarchive",
    openDesktop: "Open in Desktop",
    noThreads: "No Codex threads found.",
    noApprovals: "No pending approval requests.",
    approve: "Approve",
    approveSession: "Approve for Session",
    decline: "Decline",
    submitAnswers: "Submit answers",
    unsupportedRequest: "Read only. The Control Center cannot respond to this request type.",
    quotaTitle: "Account Rate Limits",
    quotaUnavailable: "Rate limit data unavailable.",
    remaining: "remaining",
    resets: "Resets",
    windowPrimary: "Primary Window",
    windowSecondary: "Weekly Window",
    settingsTitle: "Default Configuration (~/.codex/config.toml)",
    modelLabel: "Default Model",
    effortLabel: "Default Reasoning Effort",
    customModel: "Custom model ID...",
    saveSettings: "Save to config.toml",
    saving: "Saving...",
    saved: "Saved to ~/.codex/config.toml",
    loading: "Connecting to Codex daemon...",
    actionDone: "Action completed.",
  },
  zh: {
    title: "Codex Bridge",
    subtitle: "本机共享 Daemon 控制台",
    connected: "已连接",
    disconnected: "未连接",
    refresh: "刷新",
    tabThreads: "项目与任务",
    tabApprovals: "审批队列",
    tabSettings: "配置与额度",
    searchPlaceholder: "按项目名、目录、任务标题或 ID 筛选...",
    viewGrouped: "按项目",
    viewFlat: "时间线",
    showArchived: "已归档",
    activeOnly: "活跃中",
    includeSubagents: "子代理",
    unassignedProject: "其他 / 未指定目录",
    tasksUnit: "个任务",
    subagentBadge: "子代理",
    loadMore: "加载更多会话",
    loadingMore: "加载中...",
    loaded: "已加载",
    running: "运行中",
    inspect: "详情",
    hide: "收起",
    compact: "压缩",
    interrupt: "打断",
    archive: "归档",
    unarchive: "取消归档",
    openDesktop: "桌面端打开",
    noThreads: "暂无 Codex 会话。",
    noApprovals: "当前没有待审批请求。",
    approve: "批准",
    approveSession: "本会话自动批准",
    decline: "拒绝",
    submitAnswers: "提交回答",
    unsupportedRequest: "仅供查看。控制台不支持回复此类型的请求。",
    quotaTitle: "账号实时额度",
    quotaUnavailable: "暂未获取到账号额度数据。",
    remaining: "剩余",
    resets: "重置于",
    windowPrimary: "短期窗口",
    windowSecondary: "每周窗口",
    settingsTitle: "默认配置（双向同步 ~/.codex/config.toml）",
    modelLabel: "默认模型",
    effortLabel: "默认推理强度",
    customModel: "手动输入自定义模型 ID...",
    saveSettings: "保存到 config.toml",
    saving: "保存中...",
    saved: "已同步写入 ~/.codex/config.toml",
    loading: "正在连接本机 Codex daemon...",
    actionDone: "操作已完成。",
  },
};

const state = {
  lang: (navigator.language || "en").toLowerCase().startsWith("zh") ? "zh" : "en",
  tab: "threads",
  viewMode: "grouped", // "grouped" | "flat"
  loading: true,
  busy: false,
  loadingMore: false,
  archived: false,
  includeSubagents: false,
  search: "",
  toast: null,
  data: null,
  expandedProjects: new Set(),
  _expandInitialized: false,
  inspectedThreadId: null,
  inspectedDetail: null,
  formModel: "",
  formCustomModel: "",
  formEffort: "",
};

const app = new App({ name: "Codex Bridge Control Center", version: "1.0.0" }, {});

function t(key) {
  return (I18N[state.lang] || I18N.en)[key] || key;
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortenPath(p) {
  if (!p) return "";
  return String(p).replace(/^\/Users\/[^/]+/, "~").replace(/^\/home\/[^/]+/, "~");
}

function projectBasename(cwd) {
  if (!cwd) return t("unassignedProject");
  const normalized = String(cwd).replace(/[\\/]+$/, "");
  const parts = normalized.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

function formatRelativeTime(ts) {
  if (!ts) return "";
  const ms = ts > 1e12 ? ts : ts * 1000;
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return state.lang === "zh" ? "刚刚" : "now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  return new Date(ms).toLocaleDateString();
}

function setToast(message, kind = "ok") {
  state.toast = { message, kind };
  render();
  setTimeout(() => {
    if (state.toast?.message === message) {
      state.toast = null;
      render();
    }
  }, 4000);
}

function syncFormFromData() {
  const cfg = state.data?.config || {};
  const models = state.data?.models || [];
  const currentModel = cfg.model || "";
  const known = models.some((m) => m.id === currentModel || m.model === currentModel);
  if (currentModel && !known) {
    state.formModel = "__custom__";
    state.formCustomModel = currentModel;
  } else {
    state.formModel = currentModel;
    state.formCustomModel = "";
  }
  state.formEffort = cfg.model_reasoning_effort || cfg.modelReasoningEffort || "";
}

function groupThreadsByProject(threads) {
  const map = new Map();
  for (const th of threads) {
    const key = th.cwd || "__unassigned__";
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        cwd: th.cwd || null,
        name: projectBasename(th.cwd),
        displayPath: shortenPath(th.cwd),
        threads: [],
        latestAt: 0,
        runningCount: 0,
        loadedCount: 0,
      };
      map.set(key, group);
    }
    group.threads.push(th);
    const ts = Number(th.updatedAt || th.createdAt || 0);
    if (ts > group.latestAt) group.latestAt = ts;
    if (th.liveStatus === "active" || Boolean(th.activeTurnId)) group.runningCount += 1;
    if (th.isLoaded) group.loadedCount += 1;
  }
  const groups = Array.from(map.values());
  groups.sort((a, b) => b.latestAt - a.latestAt);
  for (const g of groups) {
    g.threads.sort(
      (a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0)
    );
  }
  return groups;
}

function initDefaultExpanded(threads) {
  if (state._expandInitialized) return;
  const groups = groupThreadsByProject(threads);
  const openCount = groups.length <= 5 ? groups.length : 3;
  for (let i = 0; i < openCount; i++) {
    state.expandedProjects.add(groups[i].key);
  }
  state._expandInitialized = true;
}

function applyOverview(payload, { append = false } = {}) {
  if (!payload || typeof payload !== "object") return;
  if (append && state.data) {
    const seen = new Set((state.data.threads || []).map((x) => x.id));
    const merged = [...(state.data.threads || [])];
    for (const th of payload.threads || []) {
      if (!seen.has(th.id)) {
        seen.add(th.id);
        merged.push(th);
      }
    }
    state.data = {
      ...payload,
      threads: merged,
    };
  } else {
    state.data = payload;
  }

  if (payload.initialTab && !state._tabInitialized) {
    state.tab = payload.initialTab;
    state._tabInitialized = true;
  }
  state.loading = false;
  initDefaultExpanded(state.data.threads || []);
  syncFormFromData();
  render();
}

async function callAppTool(name, args = {}) {
  const res = await app.callServerTool({ name, arguments: args });
  if (res?.isError) {
    const msg = res?.content?.[0]?.text || "Tool call failed";
    throw new Error(msg);
  }
  if (res?.structuredContent) return res.structuredContent;
  const txt = res?.content?.[0]?.text;
  if (txt) {
    try {
      return JSON.parse(txt);
    } catch {
      return txt;
    }
  }
  return res;
}

async function refresh() {
  state.busy = true;
  render();
  try {
    const overview = await callAppTool("codex_ui_overview", {
      limit: 50,
      archived: state.archived,
      allProviders: true,
      includeSubagents: state.includeSubagents,
    });
    applyOverview(overview, { append: false });
  } catch (err) {
    state.loading = false;
    setToast(err.message, "error");
  } finally {
    state.busy = false;
    render();
  }
}

async function loadMore() {
  const cursor = state.data?.nextCursor;
  if (!cursor || state.loadingMore) return;
  state.loadingMore = true;
  renderThreadsRegion();
  try {
    const overview = await callAppTool("codex_ui_overview", {
      limit: 50,
      cursor,
      archived: state.archived,
      allProviders: true,
      includeSubagents: state.includeSubagents,
    });
    applyOverview(overview, { append: true });
  } catch (err) {
    setToast(err.message, "error");
  } finally {
    state.loadingMore = false;
    render();
  }
}

async function openProjectInDesktop(projectPath) {
  if (!projectPath) return;
  state.busy = true;
  render();
  try {
    await callAppTool("codex_open_project", { path: projectPath });
    setToast(`${t("openDesktop")}: ${projectBasename(projectPath)}`, "ok");
  } catch (err) {
    setToast(err.message, "error");
  } finally {
    state.busy = false;
    render();
  }
}

async function inspectThread(threadId) {
  if (state.inspectedThreadId === threadId) {
    state.inspectedThreadId = null;
    state.inspectedDetail = null;
    renderThreadsRegion();
    return;
  }
  state.inspectedThreadId = threadId;
  state.inspectedDetail = { loading: true };
  renderThreadsRegion();
  try {
    const detail = await callAppTool("codex_ui_thread_action", {
      action: "read",
      threadId,
    });
    state.inspectedDetail = detail;
  } catch (err) {
    state.inspectedDetail = { error: err.message };
  }
  renderThreadsRegion();
}

async function runThreadAction(action, threadId) {
  state.busy = true;
  render();
  try {
    await callAppTool("codex_ui_thread_action", { action, threadId });
    setToast(`${action}: ${t("actionDone")}`, "ok");
    if (action === "openDesktop") {
      state.busy = false;
      render();
      return;
    }
    await refresh();
  } catch (err) {
    setToast(err.message, "error");
    state.busy = false;
    render();
  }
}

async function respondApproval(requestId, epoch, response) {
  state.busy = true;
  render();
  try {
    await callAppTool("codex_ui_respond_approval", { requestId, epoch, ...response });
    setToast(t("actionDone"), "ok");
    await refresh();
  } catch (err) {
    setToast(err.message, "error");
    state.busy = false;
    render();
  }
}

async function saveSettings() {
  const modelVal =
    state.formModel === "__custom__"
      ? state.formCustomModel.trim() || null
      : state.formModel || null;
  const effortVal = state.formEffort || null;
  state.busy = true;
  render();
  try {
    const res = await callAppTool("codex_ui_update_config", {
      model: modelVal,
      reasoningEffort: effortVal,
    });
    if (res?.overview) applyOverview(res.overview);
    setToast(t("saved"), "ok");
  } catch (err) {
    setToast(err.message, "error");
  } finally {
    state.busy = false;
    render();
  }
}

function formatReset(ts) {
  if (!ts) return "";
  const ms = ts > 1e12 ? ts : ts * 1000;
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ts);
  }
}

function quotaColor(remainingPct) {
  if (remainingPct >= 50) return "var(--ok)";
  if (remainingPct >= 20) return "var(--warn)";
  return "var(--danger)";
}

function renderQuotaSection() {
  const rl = state.data?.rateLimits?.rateLimits || state.data?.rateLimits;
  if (!rl || rl.error || (!rl.primary && !rl.secondary)) {
    return `<div class="card"><div class="card-title">${esc(t("quotaTitle"))}</div><div class="brand-sub">${esc(t("quotaUnavailable"))}</div></div>`;
  }

  const windows = [];
  if (rl.primary) {
    const mins = rl.primary.windowDurationMins;
    const label = mins ? `${t("windowPrimary")} (${Math.round(mins / 60)}h)` : t("windowPrimary");
    windows.push({ label, win: rl.primary });
  }
  if (rl.secondary) {
    const mins = rl.secondary.windowDurationMins;
    const label = mins ? `${t("windowSecondary")} (${Math.round(mins / 1440)}d)` : t("windowSecondary");
    windows.push({ label, win: rl.secondary });
  }

  const rows = windows
    .map(({ label, win }) => {
      const used = Math.max(0, Math.min(100, Number(win.usedPercent ?? 0)));
      const rem = Math.max(0, 100 - used);
      const resetStr = win.resetsAt ? ` · ${t("resets")}: ${formatReset(win.resetsAt)}` : "";
      return `
        <div class="quota-row">
          <div class="quota-label">
            <span>${esc(label)}</span>
            <span><strong>${rem}%</strong> ${esc(t("remaining"))}${esc(resetStr)}</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${rem}%;background:${quotaColor(rem)}"></div>
          </div>
        </div>`;
    })
    .join("");

  const planBadge = rl.planType ? `<span class="pill accent">${esc(rl.planType)}</span>` : "";
  return `
    <div class="card">
      <div class="card-head">
        <div class="card-title">${esc(t("quotaTitle"))}</div>
        ${planBadge}
      </div>
      ${rows}
    </div>`;
}

function renderInspectorDrawer(threadId) {
  if (state.inspectedThreadId !== threadId) return "";
  if (state.inspectedDetail?.loading) {
    return `<div class="drawer"><div class="brand-sub">Loading...</div></div>`;
  }
  if (state.inspectedDetail?.error) {
    return `<div class="drawer"><div class="toast error">${esc(state.inspectedDetail.error)}</div></div>`;
  }
  const turns = state.inspectedDetail?.turns || [];
  return `
    <div class="drawer">
      ${
        turns.length === 0
          ? `<div class="brand-sub">No turns recorded yet.</div>`
          : turns
              .map((turn) => {
                const items = (turn.items || [])
                  .map((it) => {
                    if (it.type === "userMessage") {
                      return `<div><strong>User:</strong> ${esc(it.text)}</div>`;
                    }
                    if (it.type === "agentMessage") {
                      return `<pre class="pre">${esc(it.text)}</pre>`;
                    }
                    if (it.type === "commandExecution") {
                      return `<div class="mono" style="font-size:11px">$ ${esc(it.command)} (exit ${esc(it.exitCode)})</div>`;
                    }
                    if (it.type === "fileChange") {
                      const files = (it.changes || []).map((c) => c.path).join(", ");
                      return `<div class="mono" style="font-size:11px">Files: ${esc(files)}</div>`;
                    }
                    return `<div class="brand-sub">[${esc(it.type)}]</div>`;
                  })
                  .join("");
                return `<div class="turn-box"><div class="card-meta"><span class="mono">${esc(turn.id)}</span><span>${esc(turn.status)}</span></div>${items}</div>`;
              })
              .join("")
      }
    </div>`;
}

function renderTaskRow(th, { showPath = false } = {}) {
  const title = th.name || th.preview || th.id;
  const isInspected = state.inspectedThreadId === th.id;
  const isRunning = th.liveStatus === "active" || Boolean(th.activeTurnId);
  const dotClass = isRunning ? "running" : th.isLoaded ? "loaded" : "";
  const relTime = formatRelativeTime(th.updatedAt || th.createdAt);
  const shortId = String(th.id || "").slice(0, 8);

  return `
    <div class="task-row">
      <div class="task-main">
        <div class="task-info" data-inspect="${esc(th.id)}">
          <div class="task-title-line">
            <span class="status-dot ${dotClass}" title="${esc(isRunning ? t("running") : th.isLoaded ? t("loaded") : "idle")}"></span>
            <span class="task-title">${esc(title)}</span>
            ${th.parentThreadId ? `<span class="badge">${esc(t("subagentBadge"))}</span>` : ""}
          </div>
          <div class="task-meta">
            ${relTime ? `<span>${esc(relTime)}</span>` : ""}
            ${th.model ? `<span>· ${esc(th.model)}</span>` : ""}
            <span class="mono" title="${esc(th.id)}">· ${esc(shortId)}</span>
            ${showPath && th.cwd ? `<span class="mono">· ${esc(shortenPath(th.cwd))}</span>` : ""}
          </div>
        </div>
        <div class="task-actions">
          <button class="btn sm" data-inspect="${esc(th.id)}">${esc(isInspected ? t("hide") : t("inspect"))}</button>
          ${showPath && th.cwd ? `<button class="btn sm" data-thread-action="openDesktop" data-tid="${esc(th.id)}" ${state.busy ? "disabled" : ""}>${esc(t("openDesktop"))}</button>` : ""}
          <button class="btn sm" data-thread-action="compact" data-tid="${esc(th.id)}" ${state.busy ? "disabled" : ""}>${esc(t("compact"))}</button>
          ${isRunning ? `<button class="btn sm danger" data-thread-action="interrupt" data-tid="${esc(th.id)}" ${state.busy ? "disabled" : ""}>${esc(t("interrupt"))}</button>` : ""}
          <button class="btn sm" data-thread-action="${th.archived ? "unarchive" : "archive"}" data-tid="${esc(th.id)}" ${state.busy ? "disabled" : ""}>${esc(th.archived ? t("unarchive") : t("archive"))}</button>
        </div>
      </div>
      ${renderInspectorDrawer(th.id)}
    </div>`;
}

function renderThreadsListContent() {
  const all = state.data?.threads || [];
  const q = state.search.trim().toLowerCase();
  const filtered = q
    ? all.filter((th) =>
        [th.name, th.preview, th.cwd, projectBasename(th.cwd), th.id, th.model]
          .filter(Boolean)
          .some((s) => String(s).toLowerCase().includes(q))
      )
    : all;

  const loadMoreHtml = state.data?.nextCursor
    ? `<div class="load-more-wrap">
         <button id="load-more-btn" class="btn" ${state.loadingMore || state.busy ? "disabled" : ""}>
           ${esc(state.loadingMore ? t("loadingMore") : t("loadMore"))}
         </button>
       </div>`
    : "";

  if (filtered.length === 0) {
    return `<div class="empty">${esc(t("noThreads"))}</div>${loadMoreHtml}`;
  }

  if (state.viewMode === "flat") {
    return `
      <div class="project-group">
        <div class="task-list" style="border-top:none">
          ${filtered.map((th) => renderTaskRow(th, { showPath: true })).join("")}
        </div>
      </div>
      ${loadMoreHtml}`;
  }

  const groups = groupThreadsByProject(filtered);
  const folderSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>`;

  const groupCards = groups
    .map((g) => {
      const isOpen = Boolean(q) || state.expandedProjects.has(g.key);
      return `
        <div class="project-group">
          <div class="project-header" data-toggle-project="${esc(g.key)}">
            <div class="project-left">
              <span class="project-chevron">${isOpen ? "▾" : "▸"}</span>
              <span class="project-folder">${folderSvg}</span>
              <div class="project-titles">
                <span class="project-name">${esc(g.name)}</span>
                ${g.displayPath ? `<span class="project-path mono" title="${esc(g.cwd)}">${esc(g.displayPath)}</span>` : ""}
              </div>
            </div>
            <div class="project-right">
              ${g.runningCount > 0 ? `<span class="pill warn"><span class="dot"></span>${g.runningCount}</span>` : ""}
              ${g.loadedCount > 0 ? `<span class="pill ok">${esc(t("loaded"))} ${g.loadedCount}</span>` : ""}
              <span class="badge">${g.threads.length}</span>
              ${
                g.cwd
                  ? `<button class="btn sm" data-open-project="${esc(g.cwd)}" ${state.busy ? "disabled" : ""}>${esc(t("openDesktop"))}</button>`
                  : ""
              }
            </div>
          </div>
          ${
            isOpen
              ? `<div class="task-list">${g.threads.map((th) => renderTaskRow(th, { showPath: false })).join("")}</div>`
              : ""
          }
        </div>`;
    })
    .join("");

  return `<div class="grid">${groupCards}</div>${loadMoreHtml}`;
}

function renderThreadsTab() {
  const toolbar = `
    <div class="toolbar">
      <input id="search-input" class="input search-input" type="text" placeholder="${esc(t("searchPlaceholder"))}" value="${esc(state.search)}" />
      <div class="seg">
        <button class="seg-btn ${state.viewMode === "grouped" ? "active" : ""}" data-view-mode="grouped">${esc(t("viewGrouped"))}</button>
        <button class="seg-btn ${state.viewMode === "flat" ? "active" : ""}" data-view-mode="flat">${esc(t("viewFlat"))}</button>
      </div>
      <div class="seg">
        <button class="seg-btn ${!state.archived ? "active" : ""}" data-filter-archived="false">${esc(t("activeOnly"))}</button>
        <button class="seg-btn ${state.archived ? "active" : ""}" data-filter-archived="true">${esc(t("showArchived"))}</button>
      </div>
      <button class="btn sm ${state.includeSubagents ? "primary" : ""}" id="toggle-subagents-btn" ${state.busy ? "disabled" : ""}>${esc(t("includeSubagents"))}</button>
    </div>`;

  return `${toolbar}<div id="threads-list-region">${renderThreadsListContent()}</div>`;
}

function renderThreadsRegion() {
  const region = document.getElementById("threads-list-region");
  if (!region) {
    render();
    return;
  }
  region.innerHTML = renderThreadsListContent();
  bindThreadsRegionEvents(region);
}

const DECISION_REQUESTS = new Set([
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
  "execCommandApproval",
  "applyPatchApproval",
]);

function renderApprovalControls(req, index) {
  const p = req.params || {};
  const requestAttrs = `data-request-id="${esc(req.id)}" data-epoch="${esc(req.epoch)}"`;
  const disabled = state.busy ? "disabled" : "";
  if (DECISION_REQUESTS.has(req.method)) {
    const button = (decision, label, kind = "") => {
      const unavailable =
        (Array.isArray(p.availableDecisions) && !p.availableDecisions.includes(decision)) ||
        (p.kind === "humanCommand" && decision === "acceptForSession");
      return `<button class="btn sm ${kind}" ${requestAttrs} data-decision="${decision}" ${unavailable ? "disabled" : disabled}>${esc(t(label))}</button>`;
    };
    return `<div class="card-actions">
      ${button("accept", "approve", "ok")}
      ${button("acceptForSession", "approveSession")}
      ${button("decline", "decline", "danger")}
    </div>`;
  }

  if (req.method === "item/tool/requestUserInput" && Array.isArray(p.questions) && p.questions.length) {
    const fields = p.questions.map((question, i) => {
      const id = `approval-${index}-question-${i}`;
      const options = Array.isArray(question.options) ? question.options : [];
      const label = esc(question.question || question.header || question.id);
      return `<div class="field">
        <label for="${id}">${label}</label>
        <input class="input" id="${id}" name="${esc(question.id)}"
          type="${question.isSecret ? "password" : "text"}" autocomplete="off" required
          ${!question.isSecret && options.length ? `list="${id}-options"` : ""} ${disabled} />
        ${!question.isSecret && options.length ? `<datalist id="${id}-options">
          ${options.map((option) => `<option value="${esc(option.label)}" label="${esc(option.description)}"></option>`).join("")}
        </datalist>` : ""}
      </div>`;
    }).join("");
    return `<form class="form-grid" data-answer-form ${requestAttrs}>
      ${fields}
      <div class="card-actions">
        <button class="btn sm ok" type="submit" ${disabled}>${esc(t("submitAnswers"))}</button>
      </div>
    </form>`;
  }

  return `<div class="brand-sub">${esc(t("unsupportedRequest"))}</div>`;
}

function renderApprovalsTab() {
  const approvals = state.data?.pendingApprovals || [];
  if (approvals.length === 0) {
    return `<div class="empty">${esc(t("noApprovals"))}</div>`;
  }

  return `<div class="grid">${approvals
    .map((req, index) => {
      const p = req.params || {};
      const threadId = p.threadId || p.conversationId;
      const detail = DECISION_REQUESTS.has(req.method)
        ? (p.command || JSON.stringify(p, null, 2))
        : req.method === "item/tool/requestUserInput" && Array.isArray(p.questions) && p.questions.length
          ? null
          : JSON.stringify(p, null, 2);
      return `
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">${esc(req.method)}</div>
              <div class="card-meta">
                <span class="mono">id: ${esc(req.id)}</span>
                ${threadId ? `<span class="mono">· thread: ${esc(threadId)}</span>` : ""}
              </div>
            </div>
            <span class="pill warn">Pending</span>
          </div>
          ${detail !== null ? `<pre class="pre">${esc(detail)}</pre>` : ""}
          ${renderApprovalControls(req, index)}
        </div>`;
    })
    .join("")}</div>`;
}

function renderSettingsTab() {
  const models = state.data?.models || [];
  const selectedModelObj = models.find(
    (m) => m.id === state.formModel || m.model === state.formModel
  );
  const efforts =
    selectedModelObj?.supportedReasoningEfforts?.length > 0
      ? selectedModelObj.supportedReasoningEfforts
      : ["low", "medium", "high", "xhigh"];

  const modelOptions = [
    `<option value="">(Codex Default)</option>`,
    ...models.map((m) => {
      const val = m.model || m.id;
      const sel = state.formModel === val || state.formModel === m.id ? "selected" : "";
      return `<option value="${esc(val)}" ${sel}>${esc(m.displayName || val)}${m.isDefault ? " ★" : ""}</option>`;
    }),
    `<option value="__custom__" ${state.formModel === "__custom__" ? "selected" : ""}>Custom...</option>`,
  ].join("");

  const effortOptions = [
    `<option value="">(Model Default)</option>`,
    ...efforts.map((ef) => {
      const sel = state.formEffort === ef ? "selected" : "";
      return `<option value="${esc(ef)}" ${sel}>${esc(ef)}</option>`;
    }),
  ].join("");

  return `
    <div class="grid">
      ${renderQuotaSection()}
      <div class="card">
        <div class="card-title">${esc(t("settingsTitle"))}</div>
        <div class="form-grid">
          <div class="field">
            <label for="model-select">${esc(t("modelLabel"))}</label>
            <select id="model-select" class="select">${modelOptions}</select>
            ${
              state.formModel === "__custom__"
                ? `<input id="custom-model-input" class="input" type="text" placeholder="${esc(t("customModel"))}" value="${esc(state.formCustomModel)}" />`
                : ""
            }
          </div>
          <div class="field">
            <label for="effort-select">${esc(t("effortLabel"))}</label>
            <select id="effort-select" class="select">${effortOptions}</select>
          </div>
        </div>
        <div class="card-actions" style="margin-top:4px">
          <button id="save-settings-btn" class="btn primary" ${state.busy ? "disabled" : ""}>${esc(state.busy ? t("saving") : t("saveSettings"))}</button>
        </div>
      </div>
    </div>`;
}

const BRAND_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="18" height="18"><g fill="none" stroke="currentColor" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"><path d="M62 42 82 22h13l11 11v13L77 75H63l-6-6"/><path d="M66 86 46 106H33L22 95V82l29-29h14l6 6" opacity="0.72"/></g></svg>`;

function render() {
  const root = document.getElementById("app");
  if (!root) return;

  const connected = Boolean(state.data?.connected);
  const modeLabel = state.data?.activeMode || state.data?.mode || "daemon";
  const version = state.data?.daemon?.appServerVersion || state.data?.daemon?.cliVersion || "";
  const approvalCount = (state.data?.pendingApprovals || []).length;
  const threadCount = (state.data?.threads || []).length;
  const hasMore = Boolean(state.data?.nextCursor);

  let bodyHtml = "";
  if (state.loading && !state.data) {
    bodyHtml = `<div class="empty">${esc(t("loading"))}</div>`;
  } else if (state.tab === "threads") {
    bodyHtml = renderThreadsTab();
  } else if (state.tab === "approvals") {
    bodyHtml = renderApprovalsTab();
  } else {
    bodyHtml = renderSettingsTab();
  }

  root.innerHTML = `
    <div class="shell">
      <div class="topbar">
        <div class="brand">
          <div class="brand-icon">${BRAND_LOGO_SVG}</div>
          <div>
            <div class="brand-title">${esc(t("title"))}</div>
            <div class="brand-sub">${esc(t("subtitle"))}${version ? ` · v${esc(version)}` : ""}</div>
          </div>
        </div>
        <div class="topbar-actions">
          <span class="pill ${connected ? "ok" : "danger"}">
            <span class="dot"></span>
            ${esc(connected ? `${t("connected")} (${modeLabel})` : t("disconnected"))}
          </span>
          <button id="lang-btn" class="btn sm">${state.lang === "zh" ? "EN" : "中文"}</button>
          <button id="refresh-btn" class="btn sm" ${state.busy ? "disabled" : ""}>${esc(t("refresh"))}</button>
        </div>
      </div>

      ${state.toast ? `<div class="toast ${esc(state.toast.kind)}">${esc(state.toast.message)}</div>` : ""}
      ${state.data?.error ? `<div class="toast error">${esc(state.data.error)}</div>` : ""}

      <div class="tabs">
        <button class="tab-btn ${state.tab === "threads" ? "active" : ""}" data-tab="threads">
          ${esc(t("tabThreads"))} <span class="badge">${threadCount}${hasMore ? "+" : ""}</span>
        </button>
        <button class="tab-btn ${state.tab === "approvals" ? "active" : ""}" data-tab="approvals">
          ${esc(t("tabApprovals"))} <span class="badge ${approvalCount > 0 ? "alert" : ""}">${approvalCount}</span>
        </button>
        <button class="tab-btn ${state.tab === "settings" ? "active" : ""}" data-tab="settings">
          ${esc(t("tabSettings"))}
        </button>
      </div>

      ${bodyHtml}
    </div>`;

  bindEvents(root);
}

function bindThreadsRegionEvents(container) {
  container.querySelectorAll("[data-toggle-project]").forEach((hdr) => {
    hdr.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const key = hdr.getAttribute("data-toggle-project");
      if (state.expandedProjects.has(key)) {
        state.expandedProjects.delete(key);
      } else {
        state.expandedProjects.add(key);
      }
      renderThreadsRegion();
    });
  });

  container.querySelectorAll("[data-open-project]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openProjectInDesktop(btn.getAttribute("data-open-project"));
    });
  });

  container.querySelectorAll("[data-inspect]").forEach((el) => {
    el.addEventListener("click", () => inspectThread(el.getAttribute("data-inspect")));
  });

  container.querySelectorAll("[data-thread-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      runThreadAction(
        btn.getAttribute("data-thread-action"),
        btn.getAttribute("data-tid")
      );
    });
  });

  container.querySelector("#load-more-btn")?.addEventListener("click", () => loadMore());
}

function bindEvents(root) {
  root.querySelector("#refresh-btn")?.addEventListener("click", () => refresh());
  root.querySelector("#lang-btn")?.addEventListener("click", () => {
    state.lang = state.lang === "zh" ? "en" : "zh";
    render();
  });

  root.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.getAttribute("data-tab");
      render();
    });
  });

  const searchInput = root.querySelector("#search-input");
  if (searchInput) {
    let composing = false;
    searchInput.addEventListener("compositionstart", () => {
      composing = true;
    });
    searchInput.addEventListener("compositionend", (e) => {
      composing = false;
      state.search = e.target.value;
      renderThreadsRegion();
    });
    searchInput.addEventListener("input", (e) => {
      if (composing || e.isComposing) return;
      state.search = e.target.value;
      renderThreadsRegion();
    });
  }

  root.querySelectorAll("[data-view-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-view-mode");
      if (next !== state.viewMode) {
        state.viewMode = next;
        render();
      }
    });
  });

  root.querySelectorAll("[data-filter-archived]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-filter-archived") === "true";
      if (next !== state.archived) {
        state.archived = next;
        state._expandInitialized = false;
        state.expandedProjects.clear();
        refresh();
      }
    });
  });

  root.querySelector("#toggle-subagents-btn")?.addEventListener("click", () => {
    state.includeSubagents = !state.includeSubagents;
    refresh();
  });

  const threadsRegion = root.querySelector("#threads-list-region");
  if (threadsRegion) {
    bindThreadsRegionEvents(threadsRegion);
  }

  const approvalEpoch = (el) => (el.dataset.epoch === "" ? undefined : Number(el.dataset.epoch));
  root.querySelectorAll("[data-decision]").forEach((btn) => {
    btn.addEventListener("click", () => {
      respondApproval(btn.dataset.requestId, approvalEpoch(btn), { decision: btn.dataset.decision });
    });
  });

  root.querySelectorAll("[data-answer-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const answers = Object.fromEntries(new FormData(form));
      respondApproval(form.dataset.requestId, approvalEpoch(form), { answers });
    });
  });

  root.querySelector("#model-select")?.addEventListener("change", (e) => {
    state.formModel = e.target.value;
    render();
  });

  root.querySelector("#custom-model-input")?.addEventListener("input", (e) => {
    state.formCustomModel = e.target.value;
  });

  root.querySelector("#effort-select")?.addEventListener("change", (e) => {
    state.formEffort = e.target.value;
  });

  root.querySelector("#save-settings-btn")?.addEventListener("click", () => saveSettings());
}

// Register handlers BEFORE connect() per MCP Apps specification
app.ontoolinput = () => {
  state.loading = true;
  render();
};

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    applyOverview(result.structuredContent);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) {
    document.documentElement.dataset.theme = ctx.theme;
    applyDocumentTheme(ctx.theme);
  }
  if (ctx?.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  if (ctx?.locale) {
    state.lang = ctx.locale.toLowerCase().startsWith("zh") ? "zh" : "en";
    render();
  }
};

async function boot() {
  render();
  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) {
      document.documentElement.dataset.theme = ctx.theme;
      applyDocumentTheme(ctx.theme);
    }
    if (ctx?.styles?.variables) {
      applyHostStyleVariables(ctx.styles.variables);
    }
    if (ctx?.locale) {
      state.lang = ctx.locale.toLowerCase().startsWith("zh") ? "zh" : "en";
    }
    if (!state.data) {
      await refresh();
    }
  } catch (err) {
    state.loading = false;
    setToast(`Host bridge error: ${err.message}`, "error");
  }
}

boot();
