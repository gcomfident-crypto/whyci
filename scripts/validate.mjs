import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireClean = process.argv.includes("--require-clean");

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
  return result.stdout;
}

async function main() {
  run("npm", ["test"]);
  run("npm", ["audit", "--audit-level=high"]);
  run(process.execPath, ["scripts/scan-public.mjs"]);
  run("git", ["diff", "--check"]);

  const temporary = await mkdtemp(path.join(os.tmpdir(), "whyci-validate-"));
  try {
    const packOutput = run(
      "npm",
      ["pack", "--json", "--pack-destination", temporary],
      { capture: true },
    );
    const pack = JSON.parse(packOutput)[0];
    assert.equal(pack.name, "whyci");
    assert.ok(pack.files.some((entry) => entry.path === "src/cli.js"));
    assert.ok(!pack.files.some((entry) => entry.path.startsWith("test/")));
    const tarball = path.join(temporary, pack.filename);

    const consumer = path.join(temporary, "consumer");
    const project = path.join(consumer, "project");
    await mkdir(path.join(project, ".github/workflows"), { recursive: true });
    await writeFile(
      path.join(consumer, "package.json"),
      `${JSON.stringify({ private: true }, null, 2)}\n`,
    );
    await writeFile(
      path.join(project, ".github/workflows/ci.yml"),
      "name: Clean install smoke\non:\n  push:\n    branches: [main]\n    paths: ['src/**']\n",
    );
    run(
      "npm",
      ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarball],
      { cwd: consumer },
    );
    const binary = path.join(consumer, "node_modules/.bin/whyci");
    const smokeOutput = run(
      binary,
      [
        ".github/workflows/ci.yml",
        "--repo",
        project,
        "--event",
        "push",
        "--branch",
        "main",
        "--changed-file",
        "src/index.js",
        "--json",
      ],
      { cwd: project, capture: true },
    );
    const smoke = JSON.parse(smokeOutput);
    assert.equal(smoke.summary.run, 1);
    assert.equal(smoke.workflows[0].triggers, true);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }

  const status = run("git", ["status", "--porcelain", "--untracked-files=all"], {
    capture: true,
  });
  for (const privatePath of [".codex/", ".loopx/", "node_modules/"]) {
    assert.ok(!status.includes(privatePath), `${privatePath} must remain ignored`);
  }
  if (requireClean) {
    assert.equal(status, "", `worktree is not clean:\n${status}`);
  }
  process.stdout.write("WhyCI validation passed: tests, audit, public scan, pack, clean install, and CLI smoke.\n");
}

await main();
