import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const execFileAsync = promisify(execFile);

async function git(repoDir, args) {
  const { stdout } = await execFileAsync("git", args, {
    cwd: repoDir,
    timeout: 30000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return stdout.trim();
}

/**
 * Create an isolated Git worktree for a Codex thread.
 * Supports creating a new branch (`newBranch`) or detached HEAD at `ref` (default HEAD).
 */
export async function createGitWorktree({
  repoPath,
  ref = "HEAD",
  worktreePath = null,
  newBranch = null,
  lockReason = "Managed by antigravity-codex-bridge",
}) {
  if (!repoPath || typeof repoPath !== "string") {
    throw new Error("repoPath is required to create a Git worktree.");
  }
  const resolvedRepo = path.resolve(repoPath);
  if (!fs.existsSync(resolvedRepo)) {
    throw new Error(`Repository path does not exist: ${resolvedRepo}`);
  }

  const topLevel = await git(resolvedRepo, ["rev-parse", "--show-toplevel"]);
  const resolvedCommit = await git(topLevel, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]);

  const slug = crypto.randomBytes(4).toString("hex");
  const repoName = path.basename(topLevel);
  const targetDir = worktreePath
    ? path.resolve(worktreePath)
    : path.join(path.dirname(topLevel), `${repoName}-codex-wt-${slug}`);

  if (fs.existsSync(targetDir)) {
    throw new Error(`Target worktree path already exists: ${targetDir}`);
  }

  fs.mkdirSync(path.dirname(targetDir), { recursive: true });

  const addArgs = ["worktree", "add", "--lock", "--reason", lockReason];
  if (newBranch) {
    addArgs.push("-b", newBranch, targetDir, resolvedCommit);
  } else {
    addArgs.push("--detach", targetDir, resolvedCommit);
  }

  await git(topLevel, addArgs);

  return {
    repoRoot: topLevel,
    worktreePath: targetDir,
    commit: resolvedCommit,
    branch: newBranch || null,
    detached: !newBranch,
    locked: true,
  };
}
