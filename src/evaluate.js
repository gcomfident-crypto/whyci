import path from "node:path";
import { minimatch } from "minimatch";

const MATCH_OPTIONS = {
  dot: true,
  matchBase: false,
  nocase: false,
  nocomment: true,
  nonegate: true,
};

const DEFAULT_PULL_REQUEST_TYPES = new Set(["opened", "synchronize", "reopened"]);

const COMMON_FILTERS = new Set([
  "branches",
  "branches-ignore",
  "paths",
  "paths-ignore",
]);
const EVENT_FILTERS = {
  push: new Set([...COMMON_FILTERS, "tags", "tags-ignore"]),
  pull_request: new Set([...COMMON_FILTERS, "types"]),
};

function stringList(config, key) {
  if (!(key in config)) {
    return null;
  }
  const value = config[key];
  const values = typeof value === "string" ? [value] : value;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`${key} must be a non-empty string or list of strings`);
  }
  if (values.some((item) => typeof item !== "string" || item.length === 0)) {
    throw new Error(`${key} may contain only non-empty strings`);
  }
  return values;
}

function matches(value, pattern, filter) {
  try {
    return minimatch(value, pattern, MATCH_OPTIONS);
  } catch (error) {
    throw new Error(`${filter} contains invalid pattern ${JSON.stringify(pattern)}: ${error.message}`);
  }
}

function validateConfig(config, event) {
  const supported = EVENT_FILTERS[event];
  for (const key of Object.keys(config)) {
    if (!supported.has(key)) {
      throw new Error(`on.${event}.${key} is not supported by WhyCI`);
    }
  }
  if ("branches" in config && "branches-ignore" in config) {
    throw new Error(`on.${event} cannot define both branches and branches-ignore`);
  }
  if ("paths" in config && "paths-ignore" in config) {
    throw new Error(`on.${event} cannot define both paths and paths-ignore`);
  }
  if (event === "push" && "tags" in config && "tags-ignore" in config) {
    throw new Error("on.push cannot define both tags and tags-ignore");
  }
}

function orderedMatch(value, patterns, filter) {
  if (!patterns.some((pattern) => !pattern.startsWith("!"))) {
    throw new Error(`${filter} must contain at least one positive pattern`);
  }

  let included = false;
  const trace = [];
  for (const rawPattern of patterns) {
    const negative = rawPattern.startsWith("!");
    const pattern = negative ? rawPattern.slice(1) : rawPattern;
    if (!pattern) {
      throw new Error(`${filter} contains an empty negative pattern`);
    }
    if (matches(value, pattern, filter)) {
      included = !negative;
      trace.push({ pattern: rawPattern, effect: included ? "include" : "exclude" });
    }
  }
  return { included, trace };
}

function ignoredMatch(value, patterns, filter) {
  if (patterns.some((pattern) => pattern.startsWith("!"))) {
    throw new Error(`${filter} does not support negative patterns; use its inclusive counterpart`);
  }
  const matchedPatterns = patterns.filter((pattern) => matches(value, pattern, filter));
  return { ignored: matchedPatterns.length > 0, matchedPatterns };
}

function evaluateActivity(config, event, activity) {
  if (event !== "pull_request") {
    return {
      pass: true,
      mode: "not-applicable",
      activity: null,
      patterns: [],
      reason: "push events do not have an activity-type filter",
    };
  }

  const types = stringList(config, "types");
  if (!types) {
    const pass = DEFAULT_PULL_REQUEST_TYPES.has(activity);
    return {
      pass,
      mode: "default-types",
      activity,
      patterns: [],
      reason: pass
        ? `${activity} is one of GitHub's default pull-request activity types`
        : `${activity} is not one of GitHub's default pull-request activity types`,
    };
  }
  if (!activity) {
    throw new Error("on.pull_request.types requires an activity to evaluate");
  }
  const pass = types.includes(activity);
  return {
    pass,
    mode: "types",
    activity,
    patterns: types,
    reason: pass
      ? `${activity} is listed in pull_request.types`
      : `${activity} is not listed in pull_request.types`,
  };
}

function evaluateBranch(config, event, branch) {
  if (
    event === "push" &&
    ("tags" in config || "tags-ignore" in config) &&
    !("branches" in config) &&
    !("branches-ignore" in config)
  ) {
    return {
      pass: false,
      mode: "tags-only",
      branch,
      patterns: [],
      trace: [],
      reason: "the push trigger configures tag filters but no branch filters",
    };
  }

  const branches = stringList(config, "branches");
  const ignored = stringList(config, "branches-ignore");
  if (branches) {
    const result = orderedMatch(branch, branches, `on.${event}.branches`);
    return {
      pass: result.included,
      mode: "branches",
      branch,
      patterns: branches,
      trace: result.trace,
      reason: result.included
        ? `${branch} is included by the ordered branch patterns`
        : `${branch} is not included by the ordered branch patterns`,
    };
  }
  if (ignored) {
    const result = ignoredMatch(branch, ignored, `on.${event}.branches-ignore`);
    return {
      pass: !result.ignored,
      mode: "branches-ignore",
      branch,
      patterns: ignored,
      trace: result.matchedPatterns.map((pattern) => ({ pattern, effect: "exclude" })),
      reason: result.ignored
        ? `${branch} matches branches-ignore`
        : `${branch} does not match branches-ignore`,
    };
  }
  return {
    pass: true,
    mode: "unfiltered",
    branch,
    patterns: [],
    trace: [],
    reason: "the event has no branch filter",
  };
}

export function normalizeChangedPath(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("changed files must be non-empty paths");
  }
  const portable = value.replaceAll("\\", "/").replace(/^\.\//, "");
  const normalized = path.posix.normalize(portable);
  if (
    path.posix.isAbsolute(normalized) ||
    normalized === ".." ||
    normalized.startsWith("../")
  ) {
    throw new Error(`changed file must be repository-relative: ${value}`);
  }
  return normalized;
}

function evaluatePaths(config, event, changedFiles) {
  const paths = stringList(config, "paths");
  const ignored = stringList(config, "paths-ignore");
  if (!paths && !ignored) {
    return {
      pass: true,
      mode: "unfiltered",
      patterns: [],
      files: changedFiles.map((file) => ({ path: file, included: true, trace: [] })),
      reason: "the event has no path filter",
    };
  }

  if (paths) {
    if (!paths.some((pattern) => !pattern.startsWith("!"))) {
      throw new Error(`on.${event}.paths must contain at least one positive pattern`);
    }
    const files = changedFiles.map((file) => {
      const result = orderedMatch(file, paths, `on.${event}.paths`);
      return { path: file, included: result.included, trace: result.trace };
    });
    const includedCount = files.filter((file) => file.included).length;
    return {
      pass: includedCount > 0,
      mode: "paths",
      patterns: paths,
      files,
      reason:
        includedCount > 0
          ? `${includedCount} changed file${includedCount === 1 ? "" : "s"} matched paths`
          : changedFiles.length === 0
            ? "there are no changed files to match paths"
            : "no changed file matched paths",
    };
  }

  const files = changedFiles.map((file) => {
    const result = ignoredMatch(file, ignored, `on.${event}.paths-ignore`);
    return {
      path: file,
      included: !result.ignored,
      trace: result.matchedPatterns.map((pattern) => ({ pattern, effect: "ignore" })),
    };
  });
  const includedCount = files.filter((file) => file.included).length;
  return {
    pass: changedFiles.length > 0 && includedCount > 0,
    mode: "paths-ignore",
    patterns: ignored,
    files,
    reason:
      includedCount > 0
        ? `${includedCount} changed file${includedCount === 1 ? "" : "s"} remained after paths-ignore`
        : changedFiles.length === 0
          ? "there are no changed files to evaluate"
          : "every changed file matched paths-ignore",
  };
}

export function evaluateWorkflow({ workflow, file, event, activity, branch, changedFiles }) {
  if (!(event in EVENT_FILTERS)) {
    throw new Error(`unsupported event ${JSON.stringify(event)}; use push or pull_request`);
  }
  const normalizedFiles = [...new Set(changedFiles.map(normalizeChangedPath))];
  const config = workflow.triggers[event];
  if (!config) {
    const skipped = {
      pass: false,
      mode: "not-subscribed",
      reason: `the workflow does not subscribe to ${event}`,
    };
    return {
      file,
      name: workflow.name ?? file,
      triggers: false,
      decision: "skip",
      checks: {
        event: skipped,
        activity: { pass: false, mode: "not-evaluated", reason: "event did not match" },
        branch: { pass: false, mode: "not-evaluated", reason: "event did not match" },
        paths: { pass: false, mode: "not-evaluated", reason: "event did not match", files: [] },
      },
      warnings: [],
    };
  }

  validateConfig(config, event);
  const activityCheck = evaluateActivity(config, event, activity);
  const branchCheck = evaluateBranch(config, event, branch);
  const pathCheck = evaluatePaths(config, event, normalizedFiles);
  const triggers = activityCheck.pass && branchCheck.pass && pathCheck.pass;
  const warnings = [];
  if (pathCheck.mode !== "unfiltered") {
    warnings.push({
      code: "github-side-diff-limits",
      message:
        "GitHub may use a truncated or timed-out hosted diff. Current GitHub documentation conflicts on the numeric file cap, so WhyCI evaluates the complete local file list and reports this warning instead of hard-coding one cap.",
    });
  }

  return {
    file,
    name: workflow.name ?? file,
    triggers,
    decision: triggers ? "run" : "skip",
    checks: {
      event: { pass: true, mode: "subscribed", reason: `the workflow subscribes to ${event}` },
      activity: activityCheck,
      branch: branchCheck,
      paths: pathCheck,
    },
    warnings,
  };
}
