#!/usr/bin/env node

import { realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  changedFilesForPullRequest,
  changedFilesForPush,
  currentBranch,
  discoverWorkflows,
  evaluateWorkflow,
  formatHuman,
  normalizeChangedPath,
} from "./index.js";

const VERSION = "0.1.0";
const USAGE = `WhyCI ${VERSION}

Explain why GitHub Actions workflows will or will not trigger.

Usage:
  whyci [workflow-or-directory] --event <push|pull_request> [options]

Options:
  -e, --event <event>         Event to simulate: push or pull_request.
  -b, --branch <name>         Branch to test; pull_request uses the base branch.
      --activity <type>       Pull-request activity. Defaults to synchronize.
      --changed-file <path>   Changed repository path; repeat for multiple files.
      --before <revision>     Push base revision for a two-dot diff.
      --base <revision>       Pull-request base revision for a three-dot diff.
      --head <revision>       Head revision. Defaults to HEAD.
      --repo <directory>      Repository root. Defaults to the current directory.
      --json                  Emit machine-readable JSON.
  -h, --help                  Show this help.
  -v, --version               Show the version.

Examples:
  whyci --event push --branch main --changed-file src/index.js
  whyci .github/workflows/ci.yml --event push --before HEAD^ --head HEAD
  whyci --event pull_request --branch main --base origin/main --head HEAD
`;

function parseCli(argv) {
  const parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      event: { type: "string", short: "e" },
      branch: { type: "string", short: "b" },
      activity: { type: "string" },
      "changed-file": { type: "string", multiple: true },
      before: { type: "string" },
      base: { type: "string" },
      head: { type: "string" },
      repo: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  if (parsed.positionals.length > 1) {
    throw new Error("accepts at most one workflow file or directory");
  }
  return { ...parsed, target: parsed.positionals[0] };
}

async function resolveChanges(values, repo, event) {
  const explicit = values["changed-file"] ?? [];
  if (explicit.length > 0) {
    if (values.before || values.base || values.head) {
      throw new Error("--changed-file cannot be combined with Git revision options");
    }
    return {
      files: [...new Set(explicit.map(normalizeChangedPath))],
      source: { kind: "explicit", mode: "provided" },
    };
  }

  if (event === "push") {
    if (values.base) {
      throw new Error("--base is for pull_request; use --before for push");
    }
    return changedFilesForPush(repo, values.before, values.head ?? "HEAD");
  }
  if (values.before) {
    throw new Error("--before is for push; use --base for pull_request");
  }
  if (!values.base) {
    throw new Error("pull_request simulation needs --base or one or more --changed-file options");
  }
  return changedFilesForPullRequest(repo, values.base, values.head ?? "HEAD");
}

export async function run(argv = process.argv.slice(2)) {
  const { values, target } = parseCli(argv);
  if (values.help) {
    process.stdout.write(USAGE);
    return;
  }
  if (values.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (!values.event) {
    throw new Error("--event is required");
  }
  if (!new Set(["push", "pull_request"]).has(values.event)) {
    throw new Error("--event must be push or pull_request");
  }

  const repo = path.resolve(values.repo ?? process.cwd());
  const branch = values.branch ?? (await currentBranch(repo));
  const activity =
    values.event === "pull_request" ? (values.activity ?? "synchronize") : null;
  if (values.event === "push" && values.activity) {
    throw new Error("--activity is only valid with pull_request");
  }

  const changes = await resolveChanges(values, repo, values.event);
  const definitions = await discoverWorkflows(repo, target);
  const workflows = definitions.map(({ file, workflow }) =>
    evaluateWorkflow({
      workflow,
      file,
      event: values.event,
      activity,
      branch,
      changedFiles: changes.files,
    }),
  );
  const report = {
    schemaVersion: 1,
    event: { name: values.event, activity, branch },
    changes,
    workflows,
    summary: {
      run: workflows.filter((workflow) => workflow.triggers).length,
      skip: workflows.filter((workflow) => !workflow.triggers).length,
      total: workflows.length,
    },
  };

  process.stdout.write(values.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatHuman(report)}\n`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  run().catch((error) => {
    process.stderr.write(`whyci: ${error.message}\nRun 'whyci --help' for usage.\n`);
    process.exitCode = 1;
  });
}
