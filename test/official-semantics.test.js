import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateWorkflow } from "../src/evaluate.js";
import { parseWorkflow } from "../src/workflow.js";

const fixture = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures/official-cases.json",
);
const cases = JSON.parse(await readFile(fixture, "utf8"));

for (const entry of cases) {
  test(`official semantics: ${entry.name}`, () => {
    const result = evaluateWorkflow({
      workflow: parseWorkflow(entry.workflow),
      file: "fixture.yml",
      event: entry.event,
      activity: entry.activity,
      branch: entry.branch,
      changedFiles: entry.files,
    });
    assert.equal(result.triggers, entry.expected);
  });
}
