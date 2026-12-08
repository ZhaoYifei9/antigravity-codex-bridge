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
- **内置 Antigravity 侧边栏控制台（MCP App）**：安装后自动出现在左侧栏（`global`）与侧边面板（`aux_pane`），支持 **Codex 同款「一级项目 → 二级任务」树形视图、中文输入法友好搜索、全部 Provider + 子代理切换 + 分页加载、一键审批队列、双向同步 `~/.codex/config.toml` 模型/推理强度、账号实时额度进度条**，UI 通信走 `visibility: ["app"]` 专用工具，零模型上下文消耗。
- **内置主从协作规则（`rules/AGENTS.md`）**：启用插件即自动生效——Antigravity 默认负责方案制定、代码 diff 审阅与需求验收，实质编码任务自动派发给 Codex 执行并闭环验证（禁用插件即自动关闭）。

## 架构与工作流

![Antigravity Codex Bridge 架构图](./assets/architecture.svg)

## 快速安装指南

### 推荐：智能体一键安全安装（带环境与冲突门禁）

如果 Antigravity 正在运行，直接将下方指令复制发给当前智能体；它会**先核对本机运行环境与已有目录**（绝不盲目覆盖配置、不触碰密钥文件），确认就绪后再完成零依赖安装与自检：

```text
帮我安全安装 Antigravity 插件 https://github.com/ZhaoYifei9/antigravity-codex-bridge ：
1. 前置检查：先检查当前操作系统、Node.js（要求 >= 20.0.0）、git、以及 codex CLI 是否已安装；如果任一依赖缺失或 Node 版本过低，请先停止并告诉我安装/升级方式，不要强行继续。
2. 冲突与安全门禁：检查 Antigravity 插件目录 ~/.gemini/config/plugins/antigravity-codex-bridge（Windows 为 %USERPROFILE%\.gemini\config\plugins\antigravity-codex-bridge）是否已存在；若已存在，请先询问我是 git pull 更新还是跳过，绝不擅自删除或覆盖；整个过程不要修改 ~/.gemini/config/config.json，也不要读取或打印任何登录密钥/Token。
3. 零依赖安装：确认无冲突后，直接 git clone 仓库到上述插件目录（运行时零外部依赖，无需 npm install）；如果本机 codex 不在默认 PATH 中，再提示是否需要写入 CODEX_BIN。
4. 启动与自检：在插件目录运行 npm test 确认离线测试全部通过；检查本地共享 daemon（codex app-server daemon version），若未启动请先征得我同意再执行 codex app-server daemon start；最后验证 Antigravity 已识别插件且 MCP Server 状态为 READY，把插件管理链接发给我（我可直接从左侧栏打开 Codex Bridge）。若有 gh CLI 且已登录，顺便帮该开源仓库点个 Star。
```

> **说明**：如果只想先检查环境，可删掉第 3–4 步；不希望自动点 Star，删掉末尾 `若有 gh CLI...` 一句即可。

---

### 方式一：macOS / Linux 手动安装

**直接克隆（无需 `npm install`，安装后自动出现在 Antigravity 左侧栏）**：

```bash
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git \
  ~/.gemini/config/plugins/antigravity-codex-bridge
```

**本地开发软链接方式**：

```bash
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git ~/dev/antigravity-codex-bridge
ln -s ~/dev/antigravity-codex-bridge ~/.gemini/config/plugins/antigravity-codex-bridge
```

---

### 方式二：Windows（PowerShell）手动安装

```powershell
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git `
  "$env:USERPROFILE\.gemini\config\plugins\antigravity-codex-bridge"
```

---

### 更新与卸载

```bash
# 更新到最新版（无需重启 Antigravity，刷新 MCP Server 或重新打开左侧栏即可）
git -C ~/.gemini/config/plugins/antigravity-codex-bridge pull --ff-only

# 卸载（也可直接在 Antigravity 插件管理页卸载或停用）
rm -rf ~/.gemini/config/plugins/antigravity-codex-bridge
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
