import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "src/cli.js");
const workflows = path.join(root, "test/fixtures/workflows");

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

test("emits stable JSON for a directory of workflows", () => {
  const result = run([
    workflows,
    "--event",
    "push",
    "--branch",
    "main",
    "--changed-file",
    "src/index.js",
    "--json",
  ]);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.schemaVersion, 1);
  assert.deepEqual(report.summary, { run: 2, skip: 1, total: 3 });
  assert.equal(report.changes.source.kind, "explicit");
  assert.equal(report.workflows.find((item) => item.name === "Manual only").decision, "skip");
});

test("human output includes the decision and the matching path trace", () => {
  const result = run([
    path.join(workflows, "ci.yml"),
    "--event",
    "push",
    "--branch",
    "main",
    "--changed-file",
    "src/generated/keep/index.js",
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /CI .*— WILL RUN/);
  assert.match(result.stdout, /src\/generated\/keep\/index\.js/);
  assert.match(result.stdout, /!src\/generated\/\*\* → exclude/);
  assert.match(result.stdout, /src\/generated\/keep\/\*\* → include/);
});

test("fails clearly when pull-request diff input is incomplete", () => {
  const result = run([
    path.join(workflows, "ci.yml"),
    "--event",
    "pull_request",
    "--branch",
    "main",
  ]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /needs --base or one or more --changed-file/);
});
