import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { renderMarkdown } from "./markdown.js";

const I18N = {
  en: {
    readerEmpty: "Select a conversation",
    readerHint: "Read its replies and follow each turn’s work here.",
    readerLabel: "Conversation reader",
    backToList: "Back to list",
    refreshDetail: "Refresh details",
    noTurns: "No turns recorded yet.",
    expandPrompt: "Expand full message",
    collapsePrompt: "Collapse",
    you: "You",
    imageCount: "{n} attachment(s)",
    latest: "Latest",
    idle: "Idle",
    execution: "Execution",
    stepCount: "{n} step(s)",
    commandCount: "{n} command(s)",
    questionCount: "{n} turn(s)",
    moreTurnsLoaded: "{n}+ turn(s)",
    toolCount: "{n} tool call(s)",
    loadEarlierTurns: "Load earlier turns",
    loadExecution: "Click to load steps",
    loadingExecution: "Loading steps...",
    noExecutionSteps: "No intermediate tool steps",
    loadMoreSteps: "Load more steps",
    lineCount: "{n} lines",
    stepReasoning: "Reasoning",
    stepCommentary: "Update",
    stepPlan: "Plan",
    stepRan: "Ran",
    stepRead: "Read",
    stepEdited: "Edited",
    stepSearch: "Search",
    stepSpawn: "Spawned agent",
    stepAgent: "Agent",
    stepFailed: "Failed",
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
    readerEmpty: "选择一个会话",
    readerHint: "在这里阅读回复，也可以展开查看每一轮的执行过程。",
    readerLabel: "会话阅读器",
    backToList: "返回列表",
    refreshDetail: "刷新详情",
    noTurns: "这个会话还没有对话记录。",
    expandPrompt: "展开完整内容",
    collapsePrompt: "收起",
    you: "你",
    imageCount: "{n} 张图片",
    latest: "最新",
    idle: "空闲",
    execution: "执行过程",
    stepCount: "{n} 步",
    commandCount: "{n} 个命令",
    questionCount: "{n} 次提问",
    moreTurnsLoaded: "{n}+ 次提问",
    toolCount: "{n} 次工具调用",
    loadEarlierTurns: "加载更早的对话",
    loadExecution: "点击展开执行步骤",
    loadingExecution: "加载执行步骤...",
    noExecutionSteps: "无中间执行步骤",
    loadMoreSteps: "加载更多步骤",
    lineCount: "{n} 行",
    stepReasoning: "推理",
    stepCommentary: "进度",
    stepPlan: "计划",
    stepRan: "执行命令",
    stepRead: "读取",
    stepEdited: "改动文件",
    stepSearch: "搜索",
    stepSpawn: "派发子代理",
    stepAgent: "子代理",
    stepFailed: "失败",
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
  settingsOpen: false,
  approvalsOpen: false,
  _tabInitialized: false,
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
  selectedThread: null,
  selectedArchived: null,
  readerRequest: 0,
  readerFolds: new Map(),
  hydratedTurns: new Map(),
  loadingEarlierTurns: false,
  formModel: "",
  formCustomModel: "",
  formEffort: "",
  settingsDirty: false,
};

const app = new App({ name: "Codex Bridge Control Center", version: "1.0.0" }, {});
const REFRESH_COOLDOWN = 2500;
let lastRefreshAt = -Infinity;
let refreshInFlight;
let pollTimer;
let pollingEnabled = false;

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
  state.settingsDirty = false;
}

function isThreadRunning(th) {
  return (th?.status?.type ?? th?.status) === "active" ||
    th?.liveStatus === "active" || Boolean(th?.activeTurnId);
}

function readerThreadChanged(previous, next) {
  return previous?.updatedAt !== next?.updatedAt ||
    previous?.isLoaded !== next?.isLoaded ||
    JSON.stringify(previous?.status) !== JSON.stringify(next?.status) ||
    isThreadRunning(previous) !== isThreadRunning(next);
}

function threadActivityAt(thread) {
  return Number(thread.updatedAt ?? thread.createdAt ?? 0);
}

function latestThreadFirst(a, b) {
  return threadActivityAt(b) - threadActivityAt(a);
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
    const ts = threadActivityAt(th);
    if (ts > group.latestAt) group.latestAt = ts;
    if (isThreadRunning(th)) group.runningCount += 1;
    if (th.isLoaded) group.loadedCount += 1;
  }
  const groups = Array.from(map.values());
  groups.sort((a, b) => b.latestAt - a.latestAt);
  for (const g of groups) {
    g.threads.sort(latestThreadFirst);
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

function dedupeThreads(threads) {
  const byId = new Map();
  for (const thread of threads) {
    const current = byId.get(thread.id);
    if (!current) {
      byId.set(thread.id, thread);
      continue;
    }
    const newer = threadActivityAt(thread) > threadActivityAt(current);
    const [preferred, other] = newer ? [thread, current] : [current, thread];
    byId.set(thread.id, {
      ...preferred,
      isLoaded: Boolean(preferred.isLoaded || other.isLoaded),
      activeTurnId: preferred.activeTurnId || other.activeTurnId || null,
    });
  }
  return Array.from(byId.values());
}

function applyOverview(payload, { append = false, silent = false } = {}) {
  if (!payload || typeof payload !== "object") return;
  const hadApprovals = approvalCount() > 0;
  const incoming = payload.threads || [];
  const threads = append ? [...(state.data?.threads || []), ...incoming] : incoming;
  state.data = { ...payload, threads: dedupeThreads(threads) };

  if (!state.settingsDirty && (!silent || !state.settingsOpen)) syncFormFromData();
  const initialTab = state._tabInitialized ? null : payload.initialTab;
  state._tabInitialized = true;
  if (initialTab === "settings") state.settingsOpen = true;
  const hasApprovals = approvalCount() > 0;
  if (initialTab === "approvals" || (!hadApprovals && hasApprovals)) state.approvalsOpen = true;
  else if (hadApprovals && !hasApprovals) state.approvalsOpen = false;
  state.loading = false;
  initDefaultExpanded(state.data.threads);
  if (silent) renderSilentOverview();
  else render();
  schedulePoll();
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

async function refresh({ silent = false, forceReader = false } = {}) {
  if (silent && (refreshInFlight || state.busy || state.loadingMore)) return;
  // An explicit refresh must still run after a background request, e.g. after
  // the user changes filters or performs an action.
  while (refreshInFlight) await refreshInFlight;
  const request = fetchOverview({ silent, forceReader });
  refreshInFlight = request;
  try {
    await request;
  } finally {
    refreshInFlight = null;
    schedulePoll();
  }
}

async function fetchOverview({ silent, forceReader }) {
  const { archived, includeSubagents } = state;
  if (!silent) {
    state.busy = true;
    render();
  }
  try {
    const overview = await callAppTool("codex_ui_overview", {
      // Keep previously loaded pages visible during background updates.
      limit: silent ? Math.max(50, state.data?.threads?.length ?? 0) : 50,
      archived,
      allProviders: true,
      includeSubagents,
    });
    if (archived !== state.archived || includeSubagents !== state.includeSubagents ||
        (silent && (state.busy || state.loadingMore))) return;
    const id = state.inspectedThreadId;
    const previous = state.data?.threads?.find((th) => th.id === id);
    if (overview.connected) lastRefreshAt = Date.now();
    applyOverview(overview, { silent });
    const next = state.data?.threads?.find((th) => th.id === id);
    const updateReader = silent && (isThreadRunning(next || state.inspectedDetail?.thread) ||
      readerThreadChanged(previous, next));
    if (id != null && (forceReader || updateReader)) {
      await inspectThread(id, { refresh: true, silent });
    }
  } catch (err) {
    state.loading = false;
    if (!silent || !state.data) setToast(err.message, "error");
  } finally {
    if (!silent) {
      state.busy = false;
      render();
    }
  }
}

function isVisible() {
  return !document.hidden && document.visibilityState === "visible";
}

function schedulePoll() {
  if (!pollingEnabled) return;
  clearTimeout(pollTimer);
  pollTimer = undefined;
  if (!isVisible()) return;
  const active = state.data?.threads?.some(isThreadRunning) || state.data?.pendingApprovals?.length;
  pollTimer = setTimeout(() => {
    pollTimer = undefined;
    return refreshWhenVisible();
  }, active ? 5000 : 15000);
}

async function refreshWhenVisible() {
  if (!isVisible()) {
    clearTimeout(pollTimer);
    pollTimer = undefined;
    return;
  }
  if (refreshInFlight) return;
  if (Date.now() - lastRefreshAt >= REFRESH_COOLDOWN) {
    clearTimeout(pollTimer);
    pollTimer = undefined;
    await refresh({ silent: true });
  }
  if (pollTimer === undefined) schedulePoll();
}

async function loadMore() {
  if (refreshInFlight) await refreshInFlight;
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

async function inspectThread(threadId, { refresh = false, silent = false } = {}) {
  const changed = state.inspectedThreadId !== threadId;
  if (!changed && !refresh) return;
  if (silent && (changed || state.inspectedDetail?.loading)) return;
  const request = ++state.readerRequest;
  if (changed) {
    state.selectedThread = state.data?.threads?.find((thread) => thread.id === threadId);
    state.selectedArchived = state.selectedThread?.archived ?? state.archived;
    state.readerFolds.clear();
    state.hydratedTurns.clear();
    state.loadingEarlierTurns = false;
  } else if (refresh && !silent) {
    state.hydratedTurns.clear();
    state.loadingEarlierTurns = false;
  }
  state.inspectedThreadId = threadId;
  const previous = changed ? {} : state.inspectedDetail;
  if (!silent) {
    state.inspectedDetail = { ...previous, loading: true, error: null };
    renderReaderRegion();
  }
  if (changed) {
    document.querySelectorAll("[data-inspect]").forEach((row) => {
      const selected = row.dataset.inspect === threadId;
      row.classList.toggle("selected", selected);
      row.setAttribute("aria-current", String(selected));
    });
    document.querySelector("#threads-reader h2")?.focus({ preventScroll: true });
  }
  try {
    const detail = await callAppTool("codex_ui_thread_action", { action: "read", threadId });
    if (request !== state.readerRequest) return;
    if (silent && previous?.turns?.length && detail?.turns?.length) {
      const latestIds = new Set(detail.turns.map((turn) => turn.id));
      const olderKept = previous.turns.filter((turn) => !latestIds.has(turn.id));
      const mergedTurns = [...olderKept, ...detail.turns];
      const turnsNextCursor = olderKept.length > 0
        ? (previous.turnsNextCursor ?? null)
        : (detail.turnsNextCursor ?? null);
      state.inspectedDetail = {
        ...detail,
        turns: mergedTurns,
        totalTurns: mergedTurns.length,
        turnsNextCursor,
        stats: {
          ...(detail.stats || {}),
          turnCount: mergedTurns.length,
          hasMoreTurns: Boolean(turnsNextCursor),
          firstStartedAt: mergedTurns.find((turn) => turn.startedAt != null)?.startedAt ?? detail.stats?.firstStartedAt ?? null,
          lastCompletedAt: [...mergedTurns].reverse().find((turn) => turn.completedAt != null)?.completedAt ?? detail.stats?.lastCompletedAt ?? null,
        },
      };
    } else {
      state.inspectedDetail = detail;
    }
  } catch (err) {
    if (request !== state.readerRequest || silent) return;
    state.inspectedDetail = { ...previous, loading: false, error: err.message };
  }
  renderReaderRegion({ stickToBottom: silent });
  const turns = state.inspectedDetail?.turns || [];
  const lastTurn = turns[turns.length - 1];
  if (lastTurn?.id && ["inProgress", "running", "active"].includes(lastTurn.status) &&
      (lastTurn.itemsView === "summary" || state.hydratedTurns.has(lastTurn.id))) {
    hydrateTurnItems(threadId, lastTurn.id, { force: silent });
  }
}

async function loadEarlierTurns() {
  const threadId = state.inspectedThreadId;
  const detail = state.inspectedDetail;
  if (!threadId || !detail?.turnsNextCursor || state.loadingEarlierTurns) return;
  const scrollBefore = document.getElementById("reader-scroll");
  const prevHeight = scrollBefore?.scrollHeight ?? 0;
  const prevTop = scrollBefore?.scrollTop ?? 0;
  state.loadingEarlierTurns = true;
  renderReaderRegion();
  try {
    const older = await callAppTool("codex_ui_thread_action", {
      action: "read",
      threadId,
      cursor: detail.turnsNextCursor,
    });
    if (state.inspectedThreadId !== threadId) return;
    const existing = state.inspectedDetail?.turns || [];
    const seen = new Set(existing.map((turn) => turn.id));
    const prepended = (older?.turns || []).filter((turn) => !seen.has(turn.id));
    const mergedTurns = [...prepended, ...existing];
    const nextCursor = older?.turnsNextCursor ?? null;
    state.inspectedDetail = {
      ...state.inspectedDetail,
      turns: mergedTurns,
      totalTurns: mergedTurns.length,
      turnsNextCursor: nextCursor,
      stats: {
        ...(state.inspectedDetail?.stats || {}),
        turnCount: mergedTurns.length,
        hasMoreTurns: Boolean(nextCursor),
        firstStartedAt: mergedTurns.find((turn) => turn.startedAt != null)?.startedAt ?? state.inspectedDetail?.stats?.firstStartedAt ?? null,
      },
    };
  } catch (err) {
    if (state.inspectedThreadId === threadId) setToast(err.message, "error");
  } finally {
    state.loadingEarlierTurns = false;
    if (state.inspectedThreadId === threadId) {
      renderReaderRegion();
      const scrollAfter = document.getElementById("reader-scroll");
      if (scrollAfter && prevHeight > 0) {
        scrollAfter.scrollTop = prevTop + Math.max(0, scrollAfter.scrollHeight - prevHeight);
      }
    }
  }
}

async function hydrateTurnItems(threadId, turnId, { appendCursor = null, force = false } = {}) {
  if (!threadId || !turnId || state.inspectedThreadId !== threadId) return;
  const existing = state.hydratedTurns.get(turnId);
  if (appendCursor) {
    if (existing?.loadingMore) return;
  } else if (existing?.loading || (existing?.loaded && !force)) {
    return;
  }
  state.hydratedTurns.set(turnId, {
    items: existing?.items || [],
    nextCursor: existing?.nextCursor ?? null,
    loaded: Boolean(existing?.loaded),
    loading: !appendCursor && !existing?.loaded,
    loadingMore: Boolean(appendCursor),
    error: null,
  });
  if (!force) renderReaderRegion();
  try {
    const args = { action: "readTurnItems", threadId, turnId };
    if (appendCursor) args.cursor = appendCursor;
    const res = await callAppTool("codex_ui_thread_action", args);
    if (state.inspectedThreadId !== threadId) return;
    const fetched = Array.isArray(res?.items) ? res.items : [];
    let items = fetched;
    if (appendCursor && existing?.items?.length) {
      const seen = new Set(existing.items.map((it) => it.id).filter(Boolean));
      items = [...existing.items, ...fetched.filter((it) => !it.id || !seen.has(it.id))];
    }
    state.hydratedTurns.set(turnId, {
      items,
      nextCursor: res?.nextCursor ?? null,
      loaded: true,
      loading: false,
      loadingMore: false,
      error: null,
    });
  } catch (err) {
    if (state.inspectedThreadId !== threadId) return;
    state.hydratedTurns.set(turnId, {
      items: existing?.items || [],
      nextCursor: existing?.nextCursor ?? null,
      loaded: Boolean(existing?.loaded),
      loading: false,
      loadingMore: false,
      error: err.message,
    });
  }
  renderReaderRegion({ stickToBottom: force });
}

function closeReader() {
  const previous = state.inspectedThreadId;
  state.readerRequest++;
  state.inspectedThreadId = null;
  state.inspectedDetail = null;
  state.selectedThread = null;
  state.selectedArchived = null;
  state.readerFolds.clear();
  state.hydratedTurns.clear();
  state.loadingEarlierTurns = false;
  renderReaderRegion();
  let focus = document.getElementById("search-input");
  document.querySelectorAll("[data-inspect]").forEach((row) => {
    row.classList.remove("selected");
    row.setAttribute("aria-current", "false");
    if (row.dataset.inspect === previous) focus = row;
  });
  focus?.focus({ preventScroll: true });
}

function readerNearBottom(scroll) {
  return scroll?.clientHeight > 0 && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 48;
}

function renderReaderRegion({ stickToBottom = false } = {}) {
  const region = document.getElementById("threads-reader");
  if (!region) return;
  const threadId = state.inspectedThreadId ?? "";
  const previous = region.dataset.thread === threadId ? region.querySelector("#reader-scroll") : null;
  const top = previous?.scrollTop ?? 0;
  const atBottom = stickToBottom && readerNearBottom(previous);
  const focusedTitle = region.contains(document.activeElement) && document.activeElement === region.querySelector("h2");
  region.dataset.thread = threadId;
  region.closest(".threads-layout").classList.toggle("has-selection", state.inspectedThreadId != null);
  region.innerHTML = renderReader();
  bindReaderEvents(region);
  const scroll = region.querySelector("#reader-scroll");
  if (scroll) scroll.scrollTop = atBottom ? scroll.scrollHeight - scroll.clientHeight : top;
  if (focusedTitle) region.querySelector("h2")?.focus({ preventScroll: true });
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
    if (state.inspectedThreadId === threadId && ["archive", "unarchive"].includes(action)) {
      closeReader();
    }
    await refresh();
    if (state.inspectedThreadId === threadId && ["interrupt", "compact"].includes(action)) {
      await inspectThread(threadId, { refresh: true });
    }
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
    state.settingsDirty = false;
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

function remainingQuota(quotaWindow) {
  return Math.max(0, 100 - Math.max(0, Math.min(100, Number(quotaWindow.usedPercent ?? 0))));
}

function rateLimits() {
  return state.data?.rateLimits?.rateLimits || state.data?.rateLimits;
}

function renderQuotaContent() {
  const rl = rateLimits();
  if (!rl || rl.error || (!rl.primary && !rl.secondary)) {
    return `<div class="card-title">${esc(t("quotaTitle"))}</div><div class="brand-sub">${esc(t("quotaUnavailable"))}</div>`;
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
      const rem = remainingQuota(win);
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
    <div class="card-head">
      <div class="card-title">${esc(t("quotaTitle"))}</div>
      ${planBadge}
    </div>
    ${rows}`;
}

function readerDate(value, full = false) {
  const ms = readerTimeMs(value);
  if (ms == null) return "";
  return new Intl.DateTimeFormat(state.lang === "zh" ? "zh-CN" : "en", {
    ...(full ? { month: "short", day: "numeric" } : {}),
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(ms);
}

function readerTimeMs(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  const ms = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(value);
  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? ms : null;
}

function readerDuration(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = Math.floor(ms / 1000);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  return h ? `${h}h${m ? `${m}m` : ""}` : m ? `${m}m${seconds % 60 ? `${seconds % 60}s` : ""}` : `${seconds}s`;
}

function readerTimestamp(item, fallback) {
  const ms = item?.startedAtMs ?? item?.completedAtMs;
  const date = new Date(ms ?? NaN);
  const label = Number.isFinite(date.getTime()) ? readerDate(date.toISOString()) : readerDate(fallback);
  return label ? `<time>${esc(label)}</time>` : "";
}

function renderExecutionStep(item, key) {
  let label;
  let tone = "muted";
  let description;
  let expanded = "";
  switch (item.type) {
    case "commandExecution": {
      const kind = String(item.actionKind ?? "").toLowerCase();
      label = kind === "search" ? t("stepSearch") : ["read", "listfiles", "list_files"].includes(kind) ? t("stepRead") : t("stepRan");
      tone = "command";
      description = item.command;
      expanded = `<pre class="pre">${esc(item.command)}</pre>${item.outputPreview ? `<pre class="pre">${esc(item.outputPreview)}</pre>` : ""}`;
      break;
    }
    case "fileChange": {
      label = t("stepEdited");
      tone = "edit";
      const files = (item.changes || []).map((change) => change.path).filter(Boolean);
      description = files.join(", ");
      expanded = files.length ? `<pre class="pre">${esc(files.join("\n"))}</pre>` : "";
      break;
    }
    case "reasoning":
      label = t("stepReasoning");
      description = (item.summary || []).join(" ");
      break;
    case "agentMessage":
      label = t("stepCommentary");
      description = item.text;
      break;
    case "plan":
      label = t("stepPlan");
      description = item.text;
      break;
    case "mcpToolCall":
      label = "MCP";
      tone = "tool";
      description = [item.server, item.tool].filter(Boolean).join(" / ");
      break;
    case "collabAgentToolCall":
      label = item.tool && !["spawnAgent", "spawn_agent"].includes(item.tool) ? t("stepAgent") : t("stepSpawn");
      tone = "tool";
      description = [item.agentName || item.tool, item.prompt].filter(Boolean).join(" · ");
      break;
    case "webSearch":
      label = t("stepSearch");
      tone = "command";
      description = item.query;
      break;
    default:
      label = item.type;
      description = item.tool || item.text;
  }
  if (!expanded && description && !["commandExecution", "fileChange"].includes(item.type)) {
    expanded = `<div class="step-text">${esc(description)}</div>`;
  }
  const elapsed = item.durationMs ??
    (item.startedAtMs != null && item.completedAtMs != null ? item.completedAtMs - item.startedAtMs : null);
  const failed = item.status === "failed" || (item.exitCode != null && item.exitCode !== 0);
  const meta = [failed ? t("stepFailed") : "", readerDuration(elapsed), item.outputLines != null ? t("lineCount").replace("{n}", item.outputLines) : ""].filter(Boolean).join(" · ");
  const body = `<span class="step-label"><span class="step-dot"></span>${esc(label)}</span><span class="step-description">${esc(description || item.status || "")}</span><span class="step-meta">${esc(meta)}</span>`;
  return expanded
    ? `<details class="step ${failed ? "failed" : tone}" data-reader-fold="${esc(key)}"><summary class="step-row">${body}</summary><div class="step-expanded">${expanded}</div></details>`
    : `<div class="step-row ${failed ? "failed" : tone}">${body}</div>`;
}

function renderReaderTurn(turn, index, isLast) {
  const hydrated = turn.id ? state.hydratedTurns.get(turn.id) : null;
  const items = hydrated?.loaded && hydrated.items.length ? hydrated.items : (turn.items || []);
  const turnKey = String(turn.id ?? index);
  const prompts = items.filter((item) => item.type === "userMessage").map((item, i) => {
    const text = item.text || "";
    const folded = text.length > 600 || text.split(/\r\n?|\n/).length > 10;
    const toggle = folded ? `<details class="prompt-toggle" data-reader-fold="${esc(turnKey)}:prompt:${i}"><summary><span class="prompt-show">${t("expandPrompt")}</span><span class="prompt-hide">${t("collapsePrompt")}</span></summary></details>` : "";
    const images = item.imageCount ? `<div class="message-meta">${esc(t("imageCount").replace("{n}", item.imageCount))}</div>` : "";
    return `<div class="reader-prompt">
      <div class="message-meta">${t("you")} ${readerTimestamp(item, turn.startedAt)}</div>
      <div class="prompt-bubble"><div class="md prompt-content">${renderMarkdown(text)}${images}</div>${toggle}</div>
    </div>`;
  }).join("");
  const answer = items.findLast((item) => item.type === "agentMessage" && item.phase === "final_answer") ??
    items.findLast((item) => item.type === "agentMessage" && !item.phase);
  const steps = items.filter((item) => item.type !== "userMessage" && item !== answer);
  const running = ["inProgress", "running", "active"].includes(turn.status);
  const duration = readerDuration(turn.durationMs ??
    (turn.startedAt != null && turn.completedAt != null ? readerTimeMs(turn.completedAt) - readerTimeMs(turn.startedAt) : null));
  const isLazySummary = turn.itemsView === "summary" && !hydrated?.loaded;
  let process = "";
  if (isLazySummary && turn.id) {
    const lazySummary = [
      t("execution"),
      duration && `⏱ ${duration}`,
      hydrated?.loading ? t("loadingExecution") : t("loadExecution"),
    ].filter(Boolean).join(" · ");
    const lazyOpen = running || hydrated?.loading || hydrated?.error ? " open" : "";
    const lazyBody = hydrated?.error
      ? `<div class="reader-note">${esc(hydrated.error)}</div>`
      : `<div class="reader-note">${esc(t("loadingExecution"))}</div>`;
    process = `<details class="execution execution-lazy" data-lazy-turn="${esc(turn.id)}" data-reader-fold="${esc(turnKey)}:execution"${lazyOpen}>
      <summary>${esc(lazySummary)}</summary>
      <div class="execution-steps">${lazyBody}</div>
    </details>`;
  } else if (steps.length) {
    const summary = [t("execution"), t("stepCount").replace("{n}", steps.length),
      t("commandCount").replace("{n}", steps.filter((item) => item.type === "commandExecution").length),
      duration && `⏱ ${duration}`].filter(Boolean).join(" · ");
    const moreStepsBtn = hydrated?.nextCursor
      ? `<div class="load-more-wrap"><button class="btn sm" data-more-steps-turn="${esc(turn.id)}" ${hydrated.loadingMore ? "disabled" : ""}>${esc(hydrated.loadingMore ? t("loadingMore") : t("loadMoreSteps"))}</button></div>`
      : "";
    process = `<details class="execution" data-reader-fold="${esc(turnKey)}:execution"${isLast || running || hydrated?.loaded ? " open" : ""}>
      <summary>${esc(summary)}</summary>
      <div class="execution-steps">${steps.map((item, i) => renderExecutionStep(item, `${turnKey}:step:${item.id ?? i}`)).join("")}${moreStepsBtn}</div>
    </details>`;
  } else if (hydrated?.loaded) {
    const emptySummary = [t("execution"), duration && `⏱ ${duration}`].filter(Boolean).join(" · ");
    process = `<details class="execution" data-reader-fold="${esc(turnKey)}:execution" open>
      <summary>${esc(emptySummary)}</summary>
      <div class="execution-steps"><div class="reader-note">${esc(t("noExecutionSteps"))}</div></div>
    </details>`;
  }
  const error = turn.error ? `<div class="reader-note">${esc(turn.error.message ?? turn.error)}</div>` : "";
  return `<article class="reader-turn">
    ${prompts}
    ${process || answer || error ? `<div class="reader-reply">
      <div class="message-meta"><span class="codex-mark">Codex</span>${readerTimestamp(answer, turn.completedAt ?? turn.startedAt)}</div>
      ${process}
      ${answer ? `<div class="md final-answer">${renderMarkdown(answer.text)}</div>` : ""}
      ${error}
    </div>` : ""}
  </article>`;
}

function renderReader() {
  const id = state.inspectedThreadId;
  if (id == null) return `<div class="reader-empty"><span class="reader-empty-icon" aria-hidden="true">▤</span><strong>${t("readerEmpty")}</strong><span>${t("readerHint")}</span></div>`;

  const detail = state.inspectedDetail || {};
  const listed = state.data?.threads?.find((thread) => thread.id === id);
  const current = state.selectedThread || {};
  const title = listed?.name || detail.thread?.name || current.name || listed?.preview || detail.thread?.preview || current.preview || id;
  const cwd = listed?.cwd || detail.thread?.cwd || current.cwd;
  const model = listed?.model || detail.thread?.model || current.model;
  const running = isThreadRunning(listed || detail.thread || current);
  const archived = listed?.archived ?? state.selectedArchived ?? detail.thread?.archived;
  const button = (action, label, cls = "") => `<button class="btn sm ${cls}" data-thread-action="${action}" data-tid="${esc(id)}" ${state.busy || (action === "read" && detail.loading) ? "disabled" : ""}>${esc(label)}</button>`;
  const stats = detail.stats || {};
  const start = stats.firstStartedAt;
  const end = stats.lastCompletedAt;
  const startLabel = readerDate(start, true);
  const endLabel = readerDate(end, new Date(readerTimeMs(start)).toDateString() !== new Date(readerTimeMs(end)).toDateString());
  const duration = startLabel && endLabel ? readerDuration(readerTimeMs(end) - readerTimeMs(start)) : "";
  const dates = startLabel && endLabel ? `${startLabel} → ${endLabel}${duration ? ` (${duration})` : ""}` : startLabel || endLabel;
  const turnCountLabel = stats.turnCount != null
    ? t(stats.hasMoreTurns ? "moreTurnsLoaded" : "questionCount").replace("{n}", stats.turnCount)
    : null;
  const meta = [dates, turnCountLabel,
    stats.toolCallCount != null && t("toolCount").replace("{n}", stats.toolCallCount), model].filter(Boolean);
  const turns = detail.turns || [];
  const earlierBtn = detail.turnsNextCursor
    ? `<div class="reader-earlier-wrap"><button class="btn sm" id="load-earlier-turns" ${state.loadingEarlierTurns || detail.loading ? "disabled" : ""}>${esc(state.loadingEarlierTurns ? t("loadingMore") : t("loadEarlierTurns"))}</button></div>`
    : "";
  return `<div class="reader-scroll" id="reader-scroll" tabindex="0" aria-label="${t("readerLabel")}">
    <header class="reader-header">
      <button class="btn sm reader-back" id="reader-back">← ${t("backToList")}</button>
      <h2 tabindex="-1">${esc(title)}</h2>
      <div class="reader-actions">
        ${cwd ? `<button class="btn sm project-chip" title="${esc(cwd)}" data-open-project="${esc(cwd)}" ${state.busy ? "disabled" : ""}>📁 ${esc(shortenPath(cwd))}</button>` : ""}
        ${button("read", t("refreshDetail"))}
        ${cwd ? button("openDesktop", t("openDesktop")) : ""}
        ${button("compact", t("compact"))}
        ${running ? button("interrupt", t("interrupt"), "danger") : ""}
        ${button(archived ? "unarchive" : "archive", t(archived ? "unarchive" : "archive"))}
      </div>
      ${meta.length ? `<div class="reader-meta" title="${esc(meta.join(" · "))}">${esc(meta.join(" · "))}</div>` : ""}
    </header>
    <div class="reader-content">
      ${detail.loading ? `<div class="reader-note" role="status">${t("loadingMore")}</div>` : ""}
      ${detail.error ? `<div class="toast error" role="alert">${esc(detail.error)}</div>` : ""}
      ${earlierBtn}
      ${turns.length ? turns.map((turn, i) => renderReaderTurn(turn, i, i === turns.length - 1)).join("")
        : !detail.loading && !detail.error ? `<div class="reader-note">${t("noTurns")}</div>` : ""}
    </div>
  </div>${turns.length ? `<button class="btn reader-latest" id="reader-latest">↓ ${t("latest")}</button>` : ""}`;
}

function renderTaskRow(th, { showPath = false } = {}) {
  const title = th.name || th.preview || th.id;
  const selected = state.inspectedThreadId === th.id;
  const running = isThreadRunning(th);
  const dot = running ? "running" : th.isLoaded ? "loaded" : "";
  const meta = [formatRelativeTime(threadActivityAt(th)), th.model, showPath && shortenPath(th.cwd)].filter(Boolean).join(" · ");
  return `<button class="task-row${selected ? " selected" : ""}" data-inspect="${esc(th.id)}" aria-current="${selected}" title="${esc(title)}">
    <span class="task-title-line">
      <span class="status-dot ${dot}" title="${esc(running ? t("running") : th.isLoaded ? t("loaded") : t("idle"))}"></span>
      <span class="task-title">${esc(title)}</span>
      ${th.parentThreadId ? `<span class="badge">${t("subagentBadge")}</span>` : ""}
    </span>
    ${meta ? `<span class="task-meta">${esc(meta)}</span>` : ""}
  </button>`;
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
    const sorted = [...filtered].sort(latestThreadFirst);
    return `
      <div class="project-group">
        <div class="task-list" style="border-top:none">
          ${sorted.map((th) => renderTaskRow(th, { showPath: true })).join("")}
        </div>
      </div>
      ${loadMoreHtml}`;
  }

  const groups = groupThreadsByProject(filtered);
  const folderSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>`;

  const groupCards = groups
    .map((g) => {
      const isOpen = Boolean(q) || g.runningCount > 0 || state.expandedProjects.has(g.key);
      return `
        <div class="project-group">
          <div class="project-header">
            <button class="project-left project-toggle" data-toggle-project="${esc(g.key)}" aria-expanded="${isOpen}">
              <span class="project-chevron">${isOpen ? "▾" : "▸"}</span>
              <span class="project-folder">${folderSvg}</span>
              <span class="project-titles">
                <span class="project-name">${esc(g.name)}</span>
                ${g.displayPath ? `<span class="project-path mono" title="${esc(g.cwd)}">${esc(g.displayPath)}</span>` : ""}
              </span>
            </button>
            <div class="project-right">
              ${g.runningCount > 0 ? `<span class="pill warn"><span class="dot"></span>${g.runningCount}</span>` : ""}
              ${g.loadedCount > 0 ? `<span class="pill ok">${esc(t("loaded"))} ${g.loadedCount}</span>` : ""}
              <span class="badge">${g.threads.length}</span>
              ${
                g.cwd
                  ? `<button class="btn sm" data-open-project="${esc(g.cwd)}" title="${t("openDesktop")}" aria-label="${t("openDesktop")}" ${state.busy ? "disabled" : ""}>↗</button>`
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

  return `<div class="threads-layout${state.inspectedThreadId != null ? " has-selection" : ""}">
    <aside class="threads-master">${toolbar}<div id="threads-list-region">${renderThreadsListContent()}</div></aside>
    <section class="threads-reader" id="threads-reader" data-thread="${esc(state.inspectedThreadId)}">${renderReader()}</section>
  </div>`;
}

function renderThreadsRegion() {
  const region = document.getElementById("threads-list-region");
  if (!region) {
    render();
    return;
  }
  const top = region.scrollTop;
  region.innerHTML = renderThreadsListContent();
  bindThreadsRegionEvents(region);
  region.scrollTop = top;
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
          ${disabled} />
        ${options.length ? `<div class="approval-options">
          ${options.map((option) => `<button type="button" class="btn sm choice-pill"
            data-answer-option="${esc(option.label)}" title="${esc(option.description)}" ${disabled}>${esc(option.label)}</button>`).join("")}
        </div>` : ""}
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

function findSettingsModel(value) {
  return (state.data?.models || []).find((m) => m.id === value || m.model === value);
}

function settingsEfforts(value) {
  const model = value
    ? findSettingsModel(value)
    : (state.data?.models || []).find((m) => m.isDefault);
  return model?.supportedReasoningEfforts ?? ["low", "medium", "high", "xhigh"];
}

function renderSettingsTab() {
  const models = state.data?.models || [];
  const selectedModel = state.formModel && findSettingsModel(state.formModel);
  const modelLabel = state.formModel === "__custom__" ? "Custom..."
    : selectedModel?.displayName || state.formModel || "(Codex Default)";
  const modelOption = (value, label, selected, detail = "", isDefault = false) =>
    `<button type="button" class="select-option" data-model-option="${esc(value)}" aria-pressed="${selected}">
      <span>${esc(label)}${isDefault ? ' <span class="model-star">★</span>' : ""}</span>
      ${detail ? `<span class="model-detail" title="${esc(detail)}">${esc(detail)}</span>` : ""}
    </button>`;
  const modelOptions = [
    modelOption("", "(Codex Default)", state.formModel === ""),
    ...models.map((m) => {
      const value = m.model || m.id;
      const detail = [value, m.description].filter(Boolean).join(" · ");
      return modelOption(value, m.displayName || value, m === selectedModel, detail, m.isDefault);
    }),
    modelOption("__custom__", "Custom...", state.formModel === "__custom__"),
  ].join("");
  const effortOptions = ["", ...settingsEfforts(state.formModel)].map((effort) =>
    `<button type="button" class="btn sm choice-pill" data-effort-option="${esc(effort)}"
      aria-pressed="${state.formEffort === effort}">${esc(effort || "(Model Default)")}</button>`
  ).join("");

  return `
    <div class="settings-drawer-grid">
      <div class="card" id="quota-region">${renderQuotaContent()}</div>
      <div class="card">
        <div class="card-title">${esc(t("settingsTitle"))}</div>
        <div class="form-grid">
          <div class="field">
            <label id="model-label" for="model-select-trigger">${esc(t("modelLabel"))}</label>
            <div class="custom-select" id="model-select">
              <button type="button" class="input select-trigger" id="model-select-trigger"
                aria-expanded="false" aria-controls="model-select-menu" aria-labelledby="model-label model-select-value">
                <span id="model-select-value">${esc(modelLabel)}</span><span class="select-arrow" aria-hidden="true"></span>
              </button>
              <div class="select-menu" id="model-select-menu" role="group" aria-labelledby="model-label" hidden>${modelOptions}</div>
            </div>
            ${
              state.formModel === "__custom__"
                ? `<input id="custom-model-input" class="input" type="text" placeholder="${esc(t("customModel"))}" value="${esc(state.formCustomModel)}" />`
                : ""
            }
          </div>
          <div class="field">
            <span class="field-label" id="effort-label">${esc(t("effortLabel"))}</span>
            <div class="effort-pills" role="group" aria-labelledby="effort-label">${effortOptions}</div>
          </div>
        </div>
        <div class="card-actions" style="margin-top:4px">
          <button id="save-settings-btn" class="btn primary" ${state.busy ? "disabled" : ""}>${esc(state.busy ? t("saving") : t("saveSettings"))}</button>
        </div>
      </div>
    </div>`;
}

const BRAND_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="18" height="18"><g fill="none" stroke="currentColor" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"><path d="M62 42 82 22h13l11 11v13L77 75H63l-6-6"/><path d="M66 86 46 106H33L22 95V82l29-29h14l6 6" opacity="0.72"/></g></svg>`;

function approvalCount() {
  return state.data?.pendingApprovals?.length ?? 0;
}

function overviewChrome() {
  const connected = Boolean(state.data?.connected);
  const modeLabel = state.data?.activeMode || state.data?.mode || "daemon";
  const version = state.data?.daemon?.appServerVersion || state.data?.daemon?.cliVersion || "";
  const threadCount = (state.data?.threads || []).length;
  const primary = rateLimits()?.primary;
  return {
    subtitle: `${t("subtitle")}${version ? ` · v${version}` : ""}`,
    connectionClass: `pill ${connected ? "ok" : "danger"}`,
    connectionText: connected ? `${t("connected")} (${modeLabel})` : t("disconnected"),
    threadBadge: `${threadCount}${state.data?.nextCursor ? "+" : ""}`,
    approvalCount: approvalCount(),
    remaining: primary ? remainingQuota(primary) : null,
  };
}

function renderQuotaSummary(remaining) {
  return remaining == null ? "" :
    `<span class="dot quota-dot" aria-hidden="true" style="background:${quotaColor(remaining)}"></span>${remaining}%`;
}

function drawerCaret(open) {
  return open ? "▴" : "▾";
}

function approvalFields(drawer) {
  return Array.from(drawer?.querySelectorAll("[data-answer-form] input") || []);
}

function approvalDraftKey(input) {
  return JSON.stringify([input.form.dataset.epoch, input.form.dataset.requestId, input.name]);
}

function approvalDrafts(drawer) {
  return new Map(approvalFields(drawer).map((input) => [approvalDraftKey(input), input.value]));
}

function restoreApprovalDrafts(drawer, drafts) {
  for (const input of approvalFields(drawer)) input.value = drafts.get(approvalDraftKey(input)) ?? "";
}

function syncHomeDrawers(chrome, { refreshApprovals = false, rebuildSettings = false } = {}) {
  const readerScroll = document.getElementById("reader-scroll");
  const pinReader = readerNearBottom(readerScroll);
  const approvalsOpen = chrome.approvalCount > 0 && state.approvalsOpen;
  const approvalsToggle = document.getElementById("toggle-approvals-btn");
  approvalsToggle.hidden = chrome.approvalCount === 0;
  approvalsToggle.setAttribute("aria-expanded", String(approvalsOpen));
  approvalsToggle.querySelector(".toggle-caret").textContent = drawerCaret(approvalsOpen);
  document.getElementById("approval-count").textContent = chrome.approvalCount;

  const settingsToggle = document.getElementById("toggle-settings-btn");
  settingsToggle.classList.toggle("active", state.settingsOpen);
  settingsToggle.setAttribute("aria-expanded", String(state.settingsOpen));
  settingsToggle.querySelector(".toggle-caret").textContent = drawerCaret(state.settingsOpen);
  const quota = document.getElementById("quota-summary");
  quota.hidden = chrome.remaining == null;
  quota.innerHTML = renderQuotaSummary(chrome.remaining);

  const approvals = document.getElementById("approvals-drawer");
  const settings = document.getElementById("settings-drawer");
  approvals.hidden = !approvalsOpen;
  settings.hidden = !state.settingsOpen;
  document.getElementById("home-drawers").hidden = !approvalsOpen && !state.settingsOpen;

  if (refreshApprovals && chrome.approvalCount === 0) {
    approvals.replaceChildren();
  } else if (refreshApprovals && approvalsOpen && !approvals.contains(document.activeElement)) {
    // Leave focused controls (including IME composition) alone.
    const drafts = approvalDrafts(approvals);
    const top = approvals.scrollTop;
    approvals.innerHTML = renderApprovalsTab();
    restoreApprovalDrafts(approvals, drafts);
    bindApprovalEvents(approvals);
    approvals.scrollTop = top;
  }

  const modelSelect = settings.querySelector("#model-select");
  if (state.settingsOpen) {
    if (rebuildSettings) renderSettingsDrawer(settings);
    else {
      const region = document.getElementById("quota-region");
      if (region) region.innerHTML = renderQuotaContent();
      positionModelMenu(modelSelect);
    }
  } else if (modelSelect) {
    setModelMenuOpen(modelSelect, false);
  }
  if (pinReader) readerScroll.scrollTop = readerScroll.scrollHeight - readerScroll.clientHeight;
}

function renderSilentOverview() {
  if (!document.getElementById("threads-list-region")) {
    render();
    return;
  }

  const chrome = overviewChrome();
  document.getElementById("bridge-subtitle").textContent = chrome.subtitle;
  document.getElementById("connection-status").className = chrome.connectionClass;
  document.getElementById("connection-text").textContent = chrome.connectionText;
  document.getElementById("thread-count").textContent = chrome.threadBadge;
  const error = document.getElementById("overview-error");
  error.hidden = !state.data?.error;
  error.textContent = state.data?.error || "";

  syncHomeDrawers(chrome, { refreshApprovals: true });
  renderThreadsRegion();
  if (state.inspectedThreadId != null) renderReaderRegion({ stickToBottom: true });
}

function render() {
  const root = document.getElementById("app");
  if (!root) return;

  const chrome = overviewChrome();
  const approvalsOpen = chrome.approvalCount > 0 && state.approvalsOpen;
  const bodyHtml = state.loading && !state.data
    ? `<div class="empty">${esc(t("loading"))}</div>`
    : renderThreadsTab();

  const listScroll = root.querySelector("#threads-list-region")?.scrollTop ?? 0;
  const readerScroll = root.querySelector("#reader-scroll")?.scrollTop ?? 0;
  const sameReader = root.querySelector("#threads-reader")?.dataset.thread === state.inspectedThreadId;
  const drafts = approvalDrafts(root.querySelector("#approvals-drawer"));
  root.innerHTML = `
    <div class="shell shell-threads">
      <div class="topbar">
        <div class="brand">
          <div class="brand-icon">${BRAND_LOGO_SVG}</div>
          <div>
            <div class="brand-title">${esc(t("title"))}</div>
            <div class="brand-meta">
              <div class="brand-sub" id="bridge-subtitle">${esc(chrome.subtitle)}</div>
              <span class="badge" id="thread-count" title="${esc(t("tabThreads"))}">${chrome.threadBadge}</span>
            </div>
          </div>
        </div>
        <div class="topbar-actions">
          <span id="connection-status" class="${chrome.connectionClass}">
            <span class="dot"></span>
            <span id="connection-text">${esc(chrome.connectionText)}</span>
          </span>
          <button type="button" id="toggle-approvals-btn" class="btn sm alert-toggle"
            aria-controls="approvals-drawer" aria-expanded="${approvalsOpen}"${chrome.approvalCount ? "" : " hidden"}>
            ${esc(t("tabApprovals"))} <span id="approval-count" class="badge alert">${chrome.approvalCount}</span>
            <span class="toggle-caret" aria-hidden="true">${drawerCaret(approvalsOpen)}</span>
          </button>
          <button type="button" id="toggle-settings-btn" class="btn sm drawer-toggle${state.settingsOpen ? " active" : ""}"
            aria-controls="settings-drawer" aria-expanded="${state.settingsOpen}">
            ${esc(t("tabSettings"))}
            <span id="quota-summary" class="quota-summary" title="${esc(t("windowPrimary"))}"${chrome.remaining == null ? " hidden" : ""}>${renderQuotaSummary(chrome.remaining)}</span>
            <span class="toggle-caret" aria-hidden="true">${drawerCaret(state.settingsOpen)}</span>
          </button>
          <button id="lang-btn" class="btn sm">${state.lang === "zh" ? "EN" : "中文"}</button>
          <button id="refresh-btn" class="btn sm" ${state.busy ? "disabled" : ""}>${esc(t("refresh"))}</button>
        </div>
      </div>

      ${state.toast ? `<div class="toast ${esc(state.toast.kind)}">${esc(state.toast.message)}</div>` : ""}
      <div class="toast error" id="overview-error" ${state.data?.error ? "" : "hidden"}>${esc(state.data?.error)}</div>

      <div id="home-drawers" class="home-drawers"${approvalsOpen || state.settingsOpen ? "" : " hidden"}>
        <section id="approvals-drawer" class="home-drawer approvals-drawer" aria-labelledby="toggle-approvals-btn"${approvalsOpen ? "" : " hidden"}>${chrome.approvalCount ? renderApprovalsTab() : ""}</section>
        <section id="settings-drawer" class="home-drawer settings-drawer" aria-labelledby="toggle-settings-btn"${state.settingsOpen ? "" : " hidden"}>${renderSettingsTab()}</section>
      </div>

      <main id="workspace-content">${bodyHtml}</main>
    </div>`;

  restoreApprovalDrafts(root.querySelector("#approvals-drawer"), drafts);
  bindEvents(root);
  const list = root.querySelector("#threads-list-region");
  if (list) list.scrollTop = listScroll;
  const reader = root.querySelector("#reader-scroll");
  if (reader && sameReader) reader.scrollTop = readerScroll;
}

function bindThreadsRegionEvents(container) {
  container.querySelectorAll("[data-toggle-project]").forEach((hdr) => {
    hdr.addEventListener("click", () => {
      const key = hdr.getAttribute("data-toggle-project");
      if (state.expandedProjects.has(key)) {
        state.expandedProjects.delete(key);
      } else {
        state.expandedProjects.add(key);
      }
      renderThreadsRegion();
      Array.from(container.querySelectorAll("[data-toggle-project]"))
        .find((button) => button.dataset.toggleProject === key)?.focus({ preventScroll: true });
    });
  });

  bindProjectOpenEvents(container);
  container.querySelectorAll("[data-inspect]").forEach((el) => {
    el.addEventListener("click", () => inspectThread(el.dataset.inspect));
  });
  container.querySelector("#load-more-btn")?.addEventListener("click", () => loadMore());
}

function bindProjectOpenEvents(container) {
  container.querySelectorAll("[data-open-project]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openProjectInDesktop(btn.getAttribute("data-open-project"));
    });
  });

}

function bindReaderEvents(container) {
  bindProjectOpenEvents(container);
  container.querySelectorAll("[data-thread-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const { threadAction, tid } = btn.dataset;
      if (threadAction === "read") inspectThread(tid, { refresh: true });
      else runThreadAction(threadAction, tid);
    });
  });
  container.querySelector("#reader-back")?.addEventListener("click", closeReader);
  container.querySelector("#load-earlier-turns")?.addEventListener("click", () => loadEarlierTurns());
  container.querySelector("#reader-latest")?.addEventListener("click", () => {
    const scroll = container.querySelector("#reader-scroll");
    scroll?.scrollTo({
      top: scroll.scrollHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
  container.querySelectorAll("[data-reader-fold]").forEach((el) => {
    const key = el.dataset.readerFold;
    if (state.readerFolds.has(key)) el.open = state.readerFolds.get(key);
    el.querySelector("summary")?.addEventListener("click", () => {
      const nextOpen = !el.open;
      state.readerFolds.set(key, nextOpen);
      if (nextOpen && el.dataset.lazyTurn) {
        hydrateTurnItems(state.inspectedThreadId, el.dataset.lazyTurn);
      }
    });
    if (el.dataset.lazyTurn) {
      el.addEventListener("toggle", () => {
        state.readerFolds.set(key, Boolean(el.open));
        if (el.open) hydrateTurnItems(state.inspectedThreadId, el.dataset.lazyTurn);
      });
    }
  });
  container.querySelectorAll("[data-more-steps-turn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const turnId = btn.dataset.moreStepsTurn;
      const cursor = state.hydratedTurns.get(turnId)?.nextCursor;
      if (cursor) hydrateTurnItems(state.inspectedThreadId, turnId, { appendCursor: cursor });
    });
  });
}

function bindApprovalEvents(root) {
  const approvalEpoch = (el) => (el.dataset.epoch === "" ? undefined : Number(el.dataset.epoch));
  root.querySelectorAll("[data-decision]").forEach((btn) => {
    btn.addEventListener("click", () => {
      respondApproval(btn.dataset.requestId, approvalEpoch(btn), { decision: btn.dataset.decision });
    });
  });

  root.querySelectorAll("[data-answer-option]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = btn.closest(".field").querySelector("input");
      input.value = btn.dataset.answerOption;
      input.focus();
    });
  });

  root.querySelectorAll("[data-answer-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const answers = Object.fromEntries(new FormData(form));
      respondApproval(form.dataset.requestId, approvalEpoch(form), { answers });
    });
  });
}

function bindEvents(root) {
  root.querySelector("#refresh-btn")?.addEventListener("click", () => refresh());
  root.querySelector("#lang-btn")?.addEventListener("click", () => {
    state.lang = state.lang === "zh" ? "en" : "zh";
    render();
  });

  root.querySelector("#toggle-approvals-btn")?.addEventListener("click", () => {
    if (!approvalCount()) return;
    state.approvalsOpen = !state.approvalsOpen;
    syncHomeDrawers(overviewChrome(), { refreshApprovals: state.approvalsOpen });
  });
  root.querySelector("#toggle-settings-btn")?.addEventListener("click", () => {
    state.settingsOpen = !state.settingsOpen;
    if (state.settingsOpen && !state.settingsDirty) syncFormFromData();
    syncHomeDrawers(overviewChrome(), { rebuildSettings: state.settingsOpen });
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
        closeReader();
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

  const reader = root.querySelector("#threads-reader");
  if (reader) bindReaderEvents(reader);

  const approvals = root.querySelector("#approvals-drawer");
  if (approvals) bindApprovalEvents(approvals);
  const settings = root.querySelector("#settings-drawer");
  if (settings) bindSettingsEvents(settings);
}

function positionModelMenu(component) {
  const menu = component?.querySelector(".select-menu");
  if (!menu || menu.hidden) return;

  // The fixed menu can escape the drawer's scroll area but stays inside the host viewport.
  const anchor = component.querySelector(".select-trigger").getBoundingClientRect();
  const viewportHeight = document.documentElement.clientHeight;
  const gap = 4;
  const margin = 8;
  const below = viewportHeight - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  const maxHeight = Math.min(280, viewportHeight / 2);
  menu.style.left = `${anchor.left}px`;
  menu.style.width = `${anchor.width}px`;
  const openAbove = below < Math.min(maxHeight, menu.scrollHeight) && above > below;
  menu.style.top = openAbove ? "auto" : `${Math.max(margin, anchor.bottom + gap)}px`;
  menu.style.bottom = openAbove ? `${Math.max(margin, viewportHeight - anchor.top + gap)}px` : "auto";
  menu.style.maxHeight = `${Math.max(0, Math.min(maxHeight, openAbove ? above : below))}px`;
}

function setModelMenuOpen(component, open) {
  component.querySelector(".select-menu").hidden = !open;
  component.querySelector(".select-trigger").setAttribute("aria-expanded", String(open));
  if (open) positionModelMenu(component);
}

function bindModelMenuDismissal() {
  document.addEventListener("click", (event) => {
    const component = document.getElementById("model-select");
    if (component && !component.contains(event.target)) setModelMenuOpen(component, false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const component = document.getElementById("model-select");
    if (!component || component.querySelector(".select-menu").hidden) return;
    setModelMenuOpen(component, false);
    component.querySelector(".select-trigger").focus();
    event.preventDefault();
  });
  const reposition = () => positionModelMenu(document.getElementById("model-select"));
  document.addEventListener("scroll", (event) => {
    if (event.target.id === "settings-drawer") reposition();
  }, true);
  window.addEventListener("resize", reposition);
}

function renderSettingsDrawer(drawer) {
  drawer.innerHTML = renderSettingsTab();
  bindSettingsEvents(drawer);
}

function bindSettingsEvents(root) {
  const component = root.querySelector("#model-select");
  if (component) {
    const menu = component.querySelector(".select-menu");
    component.querySelector(".select-trigger").addEventListener("click", () => {
      setModelMenuOpen(component, menu.hidden);
    });
    component.querySelectorAll("[data-model-option]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.formModel = btn.dataset.modelOption;
        if (state.formEffort && !settingsEfforts(state.formModel).includes(state.formEffort)) {
          state.formEffort = "";
        }
        state.settingsDirty = true;
        setModelMenuOpen(component, false);
        renderSettingsDrawer(root);
        const focusTarget = state.formModel === "__custom__" ? "#custom-model-input" : "#model-select-trigger";
        root.querySelector(focusTarget)?.focus();
      });
    });
  }

  root.querySelector("#custom-model-input")?.addEventListener("input", (e) => {
    state.settingsDirty = true;
    state.formCustomModel = e.target.value;
  });

  const effortButtons = root.querySelectorAll("[data-effort-option]");
  effortButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settingsDirty = true;
      state.formEffort = btn.dataset.effortOption;
      effortButtons.forEach((option) => option.setAttribute("aria-pressed", String(option === btn)));
    });
  });

  root.querySelector("#save-settings-btn")?.addEventListener("click", () => saveSettings());
}

// Register handlers BEFORE connect() per MCP Apps specification
app.ontoolinput = () => {
  state.loading = true;
  render();
};

app.ontoolresult = (result) => {
  if (result?.structuredContent && (state.loading || lastRefreshAt === -Infinity)) {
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
  bindModelMenuDismissal();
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
    pollingEnabled = true;
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("pageshow", refreshWhenVisible);
    await refresh({ silent: true });
  } catch (err) {
    state.loading = false;
    setToast(`Host bridge error: ${err.message}`, "error");
  }
}

boot();
