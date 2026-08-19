import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function validateRevision(value, label) {
  if (typeof value !== "string" || value.length === 0 || value.startsWith("-")) {
    throw new Error(`${label} must be a non-empty Git revision that does not start with '-'`);
  }
  return value;
}

async function git(repo, args) {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd: repo,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    const detail = String(error.stderr || error.message).trim();
    throw new Error(`Git command failed: ${detail}`);
  }
}

export async function currentBranch(repo) {
  const branch = (await git(repo, ["branch", "--show-current"])).trim();
  if (!branch) {
    throw new Error("cannot infer a branch from a detached HEAD; pass --branch");
  }
  return branch;
}

export async function changedFilesForPush(repo, before, head = "HEAD") {
  const safeHead = validateRevision(head, "--head");
  const safeBefore = validateRevision(before ?? `${safeHead}^`, "--before");
  const range = `${safeBefore}..${safeHead}`;
  return {
    files: await changedFiles(repo, range),
    source: { kind: "git", mode: "two-dot", range },
  };
}

export async function changedFilesForPullRequest(repo, base, head = "HEAD") {
  const safeBase = validateRevision(base, "--base");
  const safeHead = validateRevision(head, "--head");
  const range = `${safeBase}...${safeHead}`;
  return {
    files: await changedFiles(repo, range),
    source: { kind: "git", mode: "three-dot", range },
  };
}

async function changedFiles(repo, range) {
  const output = await git(repo, [
    "diff",
    "--name-only",
    "--diff-filter=ACDMRTUXB",
    "-z",
    range,
    "--",
  ]);
  return output.split("\0").filter(Boolean);
}
