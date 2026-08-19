import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repository = "gcomfident-crypto/whyci";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed with exit ${result.status}${result.stderr ? `\n${result.stderr}` : ""}`,
    );
  }
  if (!options.capture) {
    return "";
  }
  return result.stdout.trim();
}

async function main() {
  const metadata = JSON.parse(
    run("gh", ["api", `repos/${repository}`], { capture: true }),
  );
  assert.equal(metadata.private, false, "GitHub repository must be public");
  assert.equal(metadata.default_branch, "main");

  const localHead = run("git", ["rev-parse", "HEAD"], { capture: true });
  const remoteLine = run(
    "git",
    ["ls-remote", "--exit-code", metadata.clone_url, "refs/heads/main"],
    { capture: true },
  );
  assert.equal(remoteLine.split(/\s+/)[0], localHead, "remote main must match local HEAD");

  const temporary = await mkdtemp(path.join(os.tmpdir(), "whyci-published-"));
  const checkout = path.join(temporary, "whyci");
  try {
    run("git", ["clone", "--depth", "1", metadata.clone_url, checkout]);
    run("npm", ["ci"], { cwd: checkout });
    run("npm", ["test"], { cwd: checkout });
    const smoke = JSON.parse(
      run(
        process.execPath,
        [
          "src/cli.js",
          "test/fixtures/workflows/ci.yml",
          "--event",
          "push",
          "--branch",
          "main",
          "--changed-file",
          "src/index.js",
          "--json",
        ],
        { cwd: checkout, capture: true },
      ),
    );
    assert.equal(smoke.summary.run, 1);
    run(process.execPath, ["scripts/scan-public.mjs"], { cwd: checkout });
    assert.equal(
      run("git", ["status", "--porcelain"], { cwd: checkout, capture: true }),
      "",
      "clean checkout must remain clean after install and tests",
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }

  process.stdout.write(`Published repository verified: ${metadata.html_url} at ${localHead}.\n`);
}

await main();
