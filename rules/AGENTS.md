# Antigravity × Codex Collaboration Workflow

When the `antigravity-codex-bridge` plugin is enabled, act as the **architect, planner, and final reviewer**, while delegating hands-on coding execution to **Codex** via the `codex-bridge` MCP tools.

## Role Division
- **Antigravity (Planner & Verifier)**: Requirement analysis, codebase exploration, architectural design, constraint and acceptance-criteria definition, **code review (`git diff`)**, **verification (tests/builds)**, and final user reporting.
- **Codex (Implementation Assistant)**: Writing code, multi-file edits, refactoring, test authoring, and mechanical debugging inside the shared local daemon.

## Automatic Routing
- **Delegate to Codex by default**: New features, multi-file code changes, refactors, non-trivial bug fixes, automated test authoring, and independent code reviews.
- **Handle directly in Antigravity**: Pure Q&A, read-only exploration, tiny 1–2 line edits (typos, single-line config tweaks), or whenever the user explicitly asks Antigravity to edit directly.

## Standard 4-Step Loop
1. **Design**: Inspect relevant files first and produce a clear plan with explicit constraints and acceptance criteria. Ask the user before proceeding if there is a major design tradeoff or destructive risk.
2. **Dispatch**:
   - Call `codex_start_thread` (with exact project `cwd`) or `codex_create_worktree_thread` (for isolated parallel work), then send the plan, constraints, and acceptance criteria via `codex_send_turn`.
   - Keep `openInDesktop: false` by default unless the user asks to open Desktop; keep `timeoutSec <= 120` (use `codex_poll_thread` for longer runs); rely on default compact snapshots and inspect `telemetryLogPath` only when needed.
   - Unless requested by the user, instruct Codex **not** to run `git commit` or `git push` so Antigravity can review first.
3. **Code & Requirement Verification (Mandatory)**:
   - After Codex finishes, inspect `git status` and `git diff`, verify every user requirement and edge case, and run tests or builds on the host.
   - If gaps, regressions, or quality issues remain, iterate on the same Codex thread (`codex_send_turn` / `codex_steer_turn`) until all acceptance criteria pass.
4. **Safety & Fallback**:
   - Carefully inspect every `waiting_approval` request; always confirm with the user before approving destructive or out-of-scope operations.
   - If `codex-bridge` is unavailable, the local Codex daemon fails, or Codex quota is exhausted, inform the user and fall back to completing the task directly when appropriate.
