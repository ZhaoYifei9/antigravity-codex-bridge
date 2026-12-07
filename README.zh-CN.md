<p align="center">
  <img src="./assets/logo.svg" alt="Antigravity Codex Bridge" width="96" />
</p>

# Antigravity Codex Bridge

[English](./README.md) | **简体中文**

一个零运行时依赖的统一 **Antigravity 插件**（MCP Server + MCP App 交互控制台 + Agent Skill），直接基于 OpenAI 官方 **Codex App-Server JSON-RPC v2 协议** 构建。

它把「共享本机 Daemon 会话控制」与「Antigravity 原生子智能体编排 + 侧边栏控制台 UI」合二为一：

- **默认直连本机共享 Daemon（`daemon` 模式）**：macOS / Linux 原生通过 RFC 6455 WebSocket 直连 `$CODEX_HOME/app-server-control/app-server-control.sock`（Windows 自动走 `codex app-server proxy`），未启动时自动执行 `codex app-server daemon start`。在 Antigravity 中创建和控制的会话与 Codex CLI（`codex agents` / `codex --remote`）和 Codex 桌面端实时同步。
- **可选独立子进程模式（`stdio` 模式）**：设置 `CODEX_BRIDGE_MODE=stdio`（或 `CODEX_BRIDGE_STDIO_FALLBACK=1`）即可按独立 `codex app-server --listen stdio://` 进程运行。
- **全生命周期控制**：支持一键创建隔离 Git Worktree 线程（`codex_create_worktree_thread`）、无损不唤醒读历史、多图输入（`localImages`）、结构化输出（`outputSchema`）、中途纠偏（`turn/steer`）、随时打断（`turn/interrupt`）、代码审查（`review/start`）、上下文压缩（`compact`）、线程分叉（`fork`）、历史回退（`revert`）、双向审批队列，以及按需开启的底层 `codex_rpc` 直通。
- **内置 Antigravity 侧边栏控制台（MCP App）**：同时支持左侧栏（`global`）与侧边面板（`aux_pane`）入口，提供 **会话列表与详情查看、一键审批队列、双向同步 `~/.codex/config.toml` 模型/推理强度配置、账号实时额度进度条**，UI 通信走 `visibility: ["app"]` 专用工具，零模型上下文消耗。

## 架构与工作流

![Antigravity Codex Bridge 架构图](./assets/architecture.svg)

## 安装方式

直接克隆到 Antigravity 插件目录（无需 `npm install`，运行时零外部依赖）：

```bash
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git \
  ~/.gemini/config/plugins/antigravity-codex-bridge
```

或在本地开发时建立软链接：

```bash
ln -s /path/to/antigravity-codex-bridge ~/.gemini/config/plugins/antigravity-codex-bridge
```

## 核心工具一览

- **控制台与状态**：`codex_control_center`、`codex_status`、`codex_list_models`
- **会话与 Worktree**：`codex_list_threads`、`codex_read_thread`、`codex_start_thread`、`codex_create_worktree_thread`、`codex_resume_thread`、`codex_manage_thread`（`fork`/`compact`/`rename`/`archive`/`unarchive`/`revert`/`delete`）
- **运行与实时控制**：`codex_send_turn`（默认返回精简摘要并自动归档完整遥测到 `telemetryLogPath`，需要原始日志时传 `verbose: true`）、`codex_poll_thread`、`codex_steer_turn`、`codex_interrupt_turn`、`codex_review`
- **桌面联动**：`codex_open_project` 接收本地目录 `path`，验证后通过 `codex app <path>` 打开 Codex 桌面端，不新建会话。`codex_start_thread` 和 `codex_create_worktree_thread` 支持 `openInDesktop: true`，创建后打开项目目录或 worktree。控制台有工作目录的线程卡片也可点击「在桌面端打开」。
- **安全审批与底层直通**：`codex_respond_approval`、`codex_rpc`（默认关闭）。

`codex_rpc` 只在 Bridge 进程的环境变量 `CODEX_BRIDGE_ENABLE_RAW_RPC` 精确设为 `1` 时启用。可在 `mcp_config.json` 的 Bridge 环境变量中设置，然后重启 Bridge。

回复审批时请带上列表返回的 `requestId` 和 `epoch`。命令和文件请求传 `decision`，用户问答请求传 `answers`，其他类型需显式传 `rawResult`。断线会清空待审批。等待返回 `timeout` 只表示这次没等到结果，不会中断回合，可继续用 `codex_poll_thread` 查询。

## 开发与测试

```bash
# 运行离线单元测试与集成测试（含 Mock Unix-Socket/Stdio App-Server 及真实 Git worktree 测试）
npm test

# 修改 ui/src/* 后重新构建单文件 MCP App HTML
npm ci
npm run build:ui
```

## 致谢与协议

- 基于 OpenAI 官方 [Codex App-Server Protocol](https://learn.chatgpt.com/docs/app-server)。
- 设计灵感参考了社区优秀项目 [`antigravity-codex-subagent`](https://github.com/Kiraliang954321/antigravity-codex-subagent) 与 [`codex-thread-bridge`](https://github.com/saidelike/codex-thread-bridge)。
- 基于 [MIT License](./LICENSE) 开源。
