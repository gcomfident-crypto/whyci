import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkflow } from "../src/workflow.js";

test("parses scalar, list, and mapping trigger forms without treating on as boolean", () => {
  assert.deepEqual(parseWorkflow("on: push\n").triggers, { push: {} });
  assert.deepEqual(parseWorkflow("on: [push, pull_request]\n").triggers, {
    push: {},
    pull_request: {},
  });
  assert.deepEqual(
    parseWorkflow("on:\n  push:\n    branches: [main]\n  workflow_dispatch:\n").triggers,
    {
      push: { branches: ["main"] },
      workflow_dispatch: {},
    },
  );
});

test("reports malformed workflow triggers with the file name", () => {
  assert.throws(() => parseWorkflow("name: CI\n", "ci.yml"), /ci\.yml: workflow does not define/);
  assert.throws(() => parseWorkflow("on:\n  push: always\n", "ci.yml"), /on\.push must be/);
});
