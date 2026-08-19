import assert from "node:assert/strict";
import test from "node:test";
import { evaluateWorkflow, normalizeChangedPath } from "../src/evaluate.js";
import { parseWorkflow } from "../src/workflow.js";

function evaluate(source, overrides = {}) {
  return evaluateWorkflow({
    workflow: parseWorkflow(source),
    file: ".github/workflows/ci.yml",
    event: "push",
    activity: null,
    branch: "main",
    changedFiles: ["src/index.js"],
    ...overrides,
  });
}

test("requires event, branch, and path checks to all pass", () => {
  const source = `
on:
  push:
    branches: [main]
    paths: ['src/**']
`;
  assert.equal(evaluate(source).triggers, true);

  const wrongBranch = evaluate(source, { branch: "feature" });
  assert.equal(wrongBranch.triggers, false);
  assert.equal(wrongBranch.checks.branch.pass, false);
  assert.equal(wrongBranch.checks.paths.pass, true);

  const wrongPath = evaluate(source, { changedFiles: ["docs/guide.md"] });
  assert.equal(wrongPath.triggers, false);
  assert.equal(wrongPath.checks.branch.pass, true);
  assert.equal(wrongPath.checks.paths.pass, false);
});

test("applies ordered negative patterns and later re-inclusion per changed file", () => {
  const source = `
on:
  push:
    paths:
      - '**'
      - '!docs/**'
      - 'docs/keep/**'
`;
  const result = evaluate(source, {
    changedFiles: ["docs/drop/readme.md", "docs/keep/readme.md"],
  });
  assert.equal(result.triggers, true);
  assert.deepEqual(
    result.checks.paths.files.map((file) => [file.path, file.included]),
    [
      ["docs/drop/readme.md", false],
      ["docs/keep/readme.md", true],
    ],
  );
  assert.deepEqual(
    result.checks.paths.files[1].trace.map((item) => item.effect),
    ["include", "exclude", "include"],
  );
});

test("paths-ignore skips only when every changed file is ignored", () => {
  const source = `
on:
  push:
    paths-ignore: ['docs/**']
`;
  assert.equal(evaluate(source, { changedFiles: ["docs/a.md", "docs/b.md"] }).triggers, false);
  assert.equal(evaluate(source, { changedFiles: ["docs/a.md", "src/app.js"] }).triggers, true);
});

test("a path filter with no changed files skips while an unfiltered event still runs", () => {
  assert.equal(evaluate("on:\n  push:\n    paths: ['src/**']\n", { changedFiles: [] }).triggers, false);
  assert.equal(evaluate("on: push\n", { changedFiles: [] }).triggers, true);
});

test("branches-ignore excludes matching branches", () => {
  const source = "on:\n  push:\n    branches-ignore: ['release/**']\n";
  assert.equal(evaluate(source, { branch: "main" }).triggers, true);
  assert.equal(evaluate(source, { branch: "release/1.x" }).triggers, false);
});

test("pull_request branch filters use the supplied base branch and honor activity types", () => {
  const source = `
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize]
`;
  const result = evaluate(source, {
    event: "pull_request",
    activity: "synchronize",
    branch: "main",
  });
  assert.equal(result.triggers, true);
  assert.equal(result.checks.activity.pass, true);

  const closed = evaluate(source, {
    event: "pull_request",
    activity: "closed",
    branch: "main",
  });
  assert.equal(closed.triggers, false);
  assert.equal(closed.checks.activity.pass, false);
});

test("uses GitHub's default pull-request activity types when types is absent", () => {
  const source = "on: pull_request\n";
  assert.equal(
    evaluate(source, { event: "pull_request", activity: "reopened", branch: "main" }).triggers,
    true,
  );
  assert.equal(
    evaluate(source, { event: "pull_request", activity: "closed", branch: "main" }).triggers,
    false,
  );
});

test("reports a non-subscribed event without evaluating later filters", () => {
  const result = evaluate("on: pull_request\n");
  assert.equal(result.triggers, false);
  assert.equal(result.checks.event.mode, "not-subscribed");
  assert.equal(result.checks.paths.mode, "not-evaluated");
});

test("branch pushes do not match a tag-only push trigger", () => {
  const result = evaluate("on:\n  push:\n    tags: ['v*']\n");
  assert.equal(result.triggers, false);
  assert.equal(result.checks.branch.mode, "tags-only");
});

test("rejects contradictory and unsupported configurations", () => {
  assert.throws(
    () => evaluate("on:\n  push:\n    paths: ['src/**']\n    paths-ignore: ['docs/**']\n"),
    /cannot define both paths and paths-ignore/,
  );
  assert.throws(
    () => evaluate("on:\n  push:\n    paths: ['!docs/**']\n"),
    /at least one positive pattern/,
  );
  assert.throws(
    () => evaluate("on:\n  push:\n    unsupported: true\n"),
    /is not supported by WhyCI/,
  );
});

test("normalizes repository-relative paths and rejects escapes", () => {
  assert.equal(normalizeChangedPath("./src\\index.js"), "src/index.js");
  assert.throws(() => normalizeChangedPath(""), /non-empty paths/);
  assert.throws(() => normalizeChangedPath("../secret"), /repository-relative/);
  assert.throws(() => normalizeChangedPath("/tmp/file"), /repository-relative/);
});

test("path-filtered results carry the hosted-diff limit warning", () => {
  const result = evaluate("on:\n  push:\n    paths: ['src/**']\n");
  assert.deepEqual(result.warnings.map((warning) => warning.code), ["github-side-diff-limits"]);
});
