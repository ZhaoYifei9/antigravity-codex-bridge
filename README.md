<p align="center">
  <img src="./assets/logo.svg" alt="Antigravity Codex Bridge" width="96" />
</p>

# Antigravity Codex Bridge

**English** | [简体中文](./README.zh-CN.md)

A unified, zero-runtime-dependency **Antigravity Plugin** (MCP Server + MCP App Control Center + Agent Skill) built directly on OpenAI's official **Codex App-Server JSON-RPC v2 protocol**.

Unlike single-mode wrappers, **Antigravity Codex Bridge** combines:
- **Shared Local Daemon Control (`daemon` mode, default)** — Connects directly over RFC 6455 WebSocket to `$CODEX_HOME/app-server-control/app-server-control.sock` (or `codex app-server proxy` on Windows) and auto-starts `codex app-server daemon start` if needed. Threads stay 100% live and synced with Codex CLI (`codex agents`, `codex --remote`) and the Codex Desktop app.
- **Optional Isolated Subprocess (`stdio` mode)** — Set `CODEX_BRIDGE_MODE=stdio` (or `CODEX_BRIDGE_STDIO_FALLBACK=1`) to run an isolated `codex app-server --listen stdio://` child process.
- **Full Thread, Worktree, Turn & Approval Control** — Git worktree thread launching, non-resuming paginated reads, mid-turn steering (`turn/steer`), interruption (`turn/interrupt`), code review (`review/start`), multimodal `localImages`, JSON Schema `outputSchema`, `fork` / `compact` / `revert` / `archive`, bidirectional approval handling, and an opt-in raw `codex_rpc` escape hatch.
- **Built-in Antigravity MCP App Control Center** — Automatically appears in both the **Left Sidebar** (`global`) and **Side Pane** (`aux_pane`) upon installation: Codex-style two-level **Project → Task** hierarchy, IME-safe search, all-provider & subagent filters, cursor pagination, one-click approval queue, bidirectional `~/.codex/config.toml` model & reasoning-effort settings, and live account quota bars — powered by `visibility: ["app"]` tools that consume zero model context.
- **Built-in Planner/Executor Rule (`rules/AGENTS.md`)** — Ships with an always-on collaboration rule (active while the plugin is enabled) so Antigravity automatically designs, dispatches substantial coding tasks to Codex, and verifies diffs/tests before reporting back.

## Architecture

![Antigravity Codex Bridge Architecture](./assets/architecture.svg)

## Prerequisites

- **Node.js** `>= 20.0.0` (zero runtime `npm install` required; `ui/dist/app.html` is pre-bundled)
- **Codex CLI** installed and logged in (`codex login`)
- **Git** (optional, required for `codex_create_worktree_thread`)

## Quick Install Guide

### Recommended: One-Prompt Safe Agent Install (with Preflight & Safety Gates)

If Antigravity is running, simply copy and paste the prompt below into your current conversation. The agent will **verify your environment and check for conflicts first** (never overwriting existing configs or touching credentials), install with zero runtime dependencies, and run a self-check:

```text
Please safely install the Antigravity plugin https://github.com/ZhaoYifei9/antigravity-codex-bridge:
1. Preflight checks: verify my OS, Node.js (>= 20.0.0), git, and whether the `codex` CLI is installed. If anything is missing or outdated, stop and tell me how to install/upgrade it instead of forcing ahead.
2. Conflict & safety gates: check whether ~/.gemini/config/plugins/antigravity-codex-bridge (or %USERPROFILE%\.gemini\config\plugins\antigravity-codex-bridge on Windows) already exists; if it does, ask me whether to update via `git pull` or skip—never delete or overwrite without confirmation. Do not hand-edit ~/.gemini/config/config.json and never read or print any credentials/tokens.
3. Zero-dependency install: once clear, `git clone` the repository into that plugins directory (no `npm install` needed at runtime). If `codex` is not on the default PATH, let me know if setting `CODEX_BIN` is needed.
4. Verify: run `npm test` inside the plugin directory to verify all offline tests pass, check `codex app-server daemon version` (ask before running `codex app-server daemon start` if not running), confirm Antigravity discovered the plugin with MCP server status READY, and share the plugin management link so I can open Codex Bridge from the left sidebar. If `gh` CLI is authenticated, feel free to star the repo as well.
```

> **Tip**: Remove the final sentence if you prefer not to star the repo automatically.

---

### Option 1: macOS / Linux Manual Install

Clone directly into Antigravity's global plugins directory (no `npm install` required; appears automatically in the left sidebar):

```bash
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git \
  ~/.gemini/config/plugins/antigravity-codex-bridge
```

Or symlink a local development checkout:

```bash
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git ~/dev/antigravity-codex-bridge
ln -s ~/dev/antigravity-codex-bridge ~/.gemini/config/plugins/antigravity-codex-bridge
```

### Option 2: Windows (PowerShell) Manual Install

```powershell
git clone https://github.com/ZhaoYifei9/antigravity-codex-bridge.git `
  "$env:USERPROFILE\.gemini\config\plugins\antigravity-codex-bridge"
```

### Updating & Uninstalling

```bash
# Update to latest master (no Antigravity restart required)
git -C ~/.gemini/config/plugins/antigravity-codex-bridge pull --ff-only

# Uninstall (or disable/uninstall directly from Antigravity's Plugins page)
rm -rf ~/.gemini/config/plugins/antigravity-codex-bridge
```

## Provided MCP Tools

| Tool | Description |
| :--- | :--- |
| `codex_control_center` | Open the interactive **Codex Bridge Control Center** MCP App (`global` sidebar & `aux_pane`) |
| `codex_status` | Daemon connectivity/version, account auth, rate limits, and pending approvals |
| `codex_list_models` | List available Codex models and supported reasoning efforts |
| `codex_list_threads` | List shared threads (`loadedOnly`, `cwd`, `searchTerm`, `parentThreadId`, `archived`, pagination) |
| `codex_read_thread` | Read thread metadata, summary turns, paginated turns, or items without resuming |
| `codex_open_project` | Open an existing local directory in Codex Desktop by passing `path` |
| `codex_start_thread` | Create a new thread on the shared daemon, optionally opening the project with `openInDesktop: true` |
| `codex_create_worktree_thread` | Create a locked Git worktree at a commit/branch and start a Codex thread inside it. Set `openInDesktop: true` to open the worktree in Codex Desktop |
| `codex_resume_thread` | Attach to an existing shared thread on the daemon |
| `codex_send_turn` | Run a prompt (`localImages`, `outputSchema`, `effort`, sync wait or async background + MCP progress); returns compact snapshots by default (`verbose: true` for raw events) and archives full telemetry to `telemetryLogPath` |
| `codex_poll_thread` | Inspect live turn output, compact item summary, diff preview, context usage warning (`>=80%`), pending approvals, and `telemetryLogPath` (`verbose: true` for raw events) |
| `codex_steer_turn` | Steer an actively running turn (`turn/steer`) with text/images without cancelling it |
| `codex_interrupt_turn` | Interrupt an actively running turn (`turn/interrupt`) |
| `codex_review` | Run structured code review (`uncommittedChanges`, `baseBranch`, `commit`, or `custom`) |
| `codex_manage_thread` | Lifecycle operations: `fork`, `compact`, `rename`, `archive`, `unarchive`, `revert`, `delete` |
| `codex_respond_approval` | List or respond to pending command, file-change, permissions, or `tool/requestUserInput` requests |
| `codex_rpc` | Invoke a `codex app-server` JSON-RPC method directly (disabled by default) |

*(Plus 4 app-only tools hidden from model context via `visibility: ["app"]`: `codex_ui_overview`, `codex_ui_update_config`, `codex_ui_thread_action`, `codex_ui_respond_approval`.)*

The Control Center's **Open in Desktop** button opens the directory from the thread's `cwd`. Desktop opening uses the local Codex CLI (`codex app <path>`) and does not create an extra thread.

For approvals, pass the listed `requestId` and `epoch` to `codex_respond_approval`. Command and file requests take a `decision`, user-input requests take `answers`, and other methods require an explicit `rawResult`. Pending approvals are invalidated on disconnect. A turn wait returning `timeout` does not interrupt the turn. Use `codex_poll_thread` to check it again.

## Environment Variables (`mcp_config.json`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CODEX_BRIDGE_MODE` | `daemon` | `daemon` (shared local daemon) or `stdio` (isolated child process) |
| `CODEX_BRIDGE_TRANSPORT` | `unix` (`proxy` on Win32) | `unix` (direct Unix socket) or `proxy` (`codex app-server proxy`) |
| `CODEX_BRIDGE_ENABLE_RAW_RPC` | unset (disabled) | Set to exactly `1` in the bridge environment and restart it to enable `codex_rpc`. Leave it disabled unless you need direct RPC access. |
| `CODEX_BRIDGE_STDIO_FALLBACK` | unset | Set to `1` to fall back to `stdio` if daemon startup fails |
| `CODEX_BIN` | auto-detected | Explicit path to the `codex` executable (auto-checks pnpm/npm/Homebrew/PATH) |
| `CODEX_DAEMON_SOCKET` | `$CODEX_HOME/app-server-control/app-server-control.sock` | Override daemon control socket path |
| `CODEX_HOME` | `~/.codex` | Override Codex home directory |
| `CODEX_REQUEST_TIMEOUT_MS` | `30000` | Per-RPC request timeout in milliseconds |
| `CODEX_BRIDGE_UI_HTML` | `ui/dist/app.html` | Override Control Center HTML file path (reloaded live on mtime change) |

## Development & Testing

```bash
# Run offline unit & integration tests (Mock Unix-socket & stdio App-Server + Git worktree tests)
npm test

# Rebuild single-file MCP App UI bundle after editing ui/src/*
npm ci
npm run build:ui
```

## Acknowledgements

- Built on OpenAI's official [Codex App-Server Protocol](https://learn.chatgpt.com/docs/app-server).
- Architectural inspiration from community projects [`antigravity-codex-subagent`](https://github.com/Kiraliang954321/antigravity-codex-subagent) and [`codex-thread-bridge`](https://github.com/saidelike/codex-thread-bridge).

## License

[MIT](./LICENSE)
