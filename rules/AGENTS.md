# Antigravity × Codex Collaboration Workflow

When the `antigravity-codex-bridge` plugin is enabled, act as the **architect, planner, and final verifier**, while delegating hands-on coding execution to **Codex** via the `codex-bridge` MCP tools.

## Role Division
- **Antigravity (Planner & Verifier)**: Requirement analysis, codebase exploration, architectural design, specification & acceptance-criteria definition, **code review (`git diff`)**, **host verification (tests/builds)**, and final user reporting.
- **Codex (Implementation Assistant)**: Writing code, multi-file edits, refactoring, test authoring, and mechanical debugging inside the shared local daemon.

## 3-Tier Automatic Routing
- **Tier 0 — Direct in Antigravity (1–3 quick steps)**: Pure Q&A, read-only exploration, tiny 1–2 line edits (typos, single-line config tweaks, git status/commits), or whenever the user explicitly asks Antigravity to edit directly.
- **Tier 1 — Single Persistent Codex Thread (deep coding)**: New features, multi-file changes, refactors, non-trivial bug fixes, or test authoring. Reuse one persistent `threadId` in the exact project `cwd` across iterations.
- **Tier 2 — Parallel Codex Fan-Out (independent tracks)**: When a task splits into 2+ independent workstreams or competing approaches (e.g., frontend + backend, alternative designs, or implementation + independent security review), launch multiple isolated worktree threads (`codex_create_worktree_thread`) with `wait: false`, then coordinate via `codex_poll_thread` and synthesize results in Antigravity.

## Standard 4-Step Loop
1. **Design & Contract**: Inspect relevant files first and define a crisp plan, explicit constraints, and **hard verification gates** (exact test/build/lint commands or measurable acceptance checks). For large specs, write a concise spec file before dispatching. Ask the user first only if there is a major design tradeoff or destructive risk.
2. **Dispatch**:
   - Call `codex_start_thread` (exact `cwd`) or `codex_create_worktree_thread` (parallel isolation), then send the plan, constraints, and hard verification gates via `codex_send_turn`.
   - Instruct Codex to **run the hard verification gates internally and self-fix until they pass** before returning a concise summary — and **not** to run `git commit` or `git push` unless requested.
   - Keep `openInDesktop: false` by default unless asked; keep `timeoutSec <= 120` (poll with `codex_poll_thread` for longer runs); use default compact snapshots and read `telemetryLogPath` only when deep debugging is needed.
3. **Code & Requirement Verification (Mandatory)**:
   - After Codex finishes, inspect `git status` and `git diff`, verify every user requirement and edge case, and re-run key tests/builds on the host.
   - If gaps, regressions, or quality issues remain, iterate on the same Codex thread (`codex_send_turn` / `codex_steer_turn`) until all acceptance criteria pass.
4. **Safety & Fallback**:
   - Carefully inspect every `waiting_approval` request; always confirm with the user before approving destructive or out-of-scope operations.
   - If `codex-bridge` is unavailable, the local Codex daemon fails, or Codex quota is exhausted, inform the user and fall back to completing the task directly when appropriate.
