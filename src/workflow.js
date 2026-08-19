import { parse } from "yaml";

function normalizeEventConfig(value, event) {
  if (value === null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`on.${event} must be a mapping or null`);
  }
  return value;
}

function normalizeTriggers(value) {
  if (typeof value === "string") {
    return { [value]: {} };
  }

  if (Array.isArray(value)) {
    const triggers = {};
    for (const event of value) {
      if (typeof event !== "string") {
        throw new Error("workflow event lists may contain only strings");
      }
      triggers[event] = {};
    }
    return triggers;
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([event, config]) => [
        event,
        normalizeEventConfig(config, event),
      ]),
    );
  }

  throw new Error("workflow must define `on` as an event, event list, or mapping");
}

export function parseWorkflow(source, file = "<workflow>") {
  let document;
  try {
    document = parse(source);
  } catch (error) {
    throw new Error(`${file}: invalid YAML: ${error.message}`);
  }

  if (!document || typeof document !== "object" || Array.isArray(document)) {
    throw new Error(`${file}: workflow root must be a mapping`);
  }
  if (!("on" in document)) {
    throw new Error(`${file}: workflow does not define an \`on\` trigger`);
  }

  try {
    return {
      name: typeof document.name === "string" ? document.name : null,
      triggers: normalizeTriggers(document.on),
    };
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}
