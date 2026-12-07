---
name: codex-bridge
description: >-
  Control OpenAI Codex via the antigravity-codex-bridge MCP connector over the
  official Codex App-Server protocol (shared local daemon or stdio). Use when
  delegating work to Codex, managing shared Codex Desktop/CLI threads, creating
  isolated Git worktree threads, steering or interrupting active turns, running
  code reviews, handling approvals, or opening the Codex Bridge Control Center.
---

# Codex Bridge Skill

`antigravity-codex-bridge` connects Antigravity directly to your local shared
`codex app-server daemon` (auto-starting it when needed) so threads created or
controlled here stay synced with Codex CLI (`codex agents` / `codex --remote`)
and the Codex Desktop app.

## Recommended Workflow

1. **Inspect state or open the Control Center**:
   - Call `codex_status` to check daemon connectivity, auth state, account quota,
     and pending approvals.
   - Call `codex_control_center` when the user wants a visual overview of
     threads, approvals, `~/.codex/config.toml` model/effort defaults, or quota
     bars.
2. **Choose the right thread creation strategy**:
   - **Existing shared thread**: Call `codex_list_threads` (optionally
     `loadedOnly: true`, `cwd`, `searchTerm`, or `parentThreadId`) and
     `codex_read_thread` (`mode: "summary" | "metadata" | "turns" | "items"`)
     before resuming.
   - **New thread in an existing directory**: Call `codex_start_thread` with
     explicit `cwd`, `sandbox`, and `approvalPolicy`.
   - **Isolated parallel coding**: Prefer `codex_create_worktree_thread` so
     Codex works inside a locked Git worktree without colliding with the user's
     active working tree.
   - **Open in Codex Desktop**: Call `codex_open_project` with an existing
     local directory as `path`. For either thread creation tool, set
     `openInDesktop: true` when the user also wants to open the project or
     worktree in Desktop. The Control Center offers **Open in Desktop** for
     threads with a working directory.
3. **Run, monitor, steer, or interrupt turns**:
   - Use `codex_send_turn` (`wait: true` with `timeoutSec <= 120` for normal
     tasks, or `wait: false` for long background tasks). Supports `localImages`,
     JSON Schema `outputSchema`, and `effort`.
   - Snapshots are compact by default to keep model context clean; full raw
     events, command outputs, and diffs are archived to `telemetryLogPath` on
     disk (read on demand or pass `verbose: true`).
   - Use `codex_poll_thread` (`waitSec <= 120` recommended) to monitor
     in-progress turns. `timeout` means the wait ended while the turn was still
     running. `disconnected` means the bridge lost the connection and cannot
     confirm the outcome.
   - Use `codex_steer_turn` to inject mid-turn course corrections without
     restarting.
   - Use `codex_interrupt_turn` to stop an active turn.
   - Use `codex_review` for structured reviews (`uncommittedChanges`,
     `baseBranch`, `commit`, or `custom`).
   - Watch `contextUsage.warning`: when utilization reaches `>= 80%`, suggest
     `codex_manage_thread` with `action: "compact"` or `action: "fork"`.
4. **Approvals & safety**:
   - When `status === "waiting_approval"` or `pendingApprovals` is non-empty,
     inspect every requested command, file patch, or question carefully.
   - Never approve destructive or out-of-scope operations (`rm -rf`, force push,
     credential exfiltration, unexpected external network writes) without asking
     the user first.
   - Respond via `codex_respond_approval` (`action: "respond"`) with the listed
     `requestId` and `epoch`. Use `decision` for command/file requests,
     `answers` for `item/tool/requestUserInput`, and an explicit `rawResult`
     for other methods. Optionally set `waitSec` to keep waiting after the
     response. After a disconnect, list requests again instead of reusing old
     approvals.
5. **Advanced RPCs**:
   - Prefer a dedicated tool. Raw `codex_rpc` is disabled by default. If the
     user needs it, set `CODEX_BRIDGE_ENABLE_RAW_RPC=1` in the bridge server
     environment and restart the bridge before calling other App-Server methods.
