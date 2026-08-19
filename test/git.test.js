import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { changedFilesForPullRequest, changedFilesForPush } from "../src/git.js";

function git(repo, ...args) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

async function write(repo, file, content) {
  const target = path.join(repo, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

test("uses two-dot push and three-dot pull-request diffs", async (context) => {
  const repo = await mkdtemp(path.join(os.tmpdir(), "whyci-git-"));
  context.after(() => rm(repo, { recursive: true, force: true }));
  git(repo, "init");
  git(repo, "symbolic-ref", "HEAD", "refs/heads/main");
  git(repo, "config", "user.name", "WhyCI Test");
  git(repo, "config", "user.email", "whyci@example.invalid");

  await write(repo, "README.md", "base\n");
  git(repo, "add", "README.md");
  git(repo, "commit", "-m", "base");
  git(repo, "branch", "feature");

  await write(repo, "docs/main.md", "main\n");
  git(repo, "add", "docs/main.md");
  git(repo, "commit", "-m", "main change");
  const push = await changedFilesForPush(repo, "HEAD^", "HEAD");
  assert.deepEqual(push.files, ["docs/main.md"]);
  assert.equal(push.source.mode, "two-dot");

  git(repo, "checkout", "feature");
  await write(repo, "src/feature.js", "feature\n");
  git(repo, "add", "src/feature.js");
  git(repo, "commit", "-m", "feature change");
  const pullRequest = await changedFilesForPullRequest(repo, "main", "feature");
  assert.deepEqual(pullRequest.files, ["src/feature.js"]);
  assert.equal(pullRequest.source.mode, "three-dot");
});
