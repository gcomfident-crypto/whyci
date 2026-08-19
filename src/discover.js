import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { parseWorkflow } from "./workflow.js";

function isWorkflowFile(file) {
  return /\.ya?ml$/i.test(file);
}

export async function discoverWorkflows(repo, target) {
  const resolved = path.resolve(repo, target ?? ".github/workflows");
  let details;
  try {
    details = await stat(resolved);
  } catch {
    throw new Error(`workflow path does not exist: ${resolved}`);
  }

  let files;
  if (details.isFile()) {
    if (!isWorkflowFile(resolved)) {
      throw new Error(`workflow file must end in .yml or .yaml: ${resolved}`);
    }
    files = [resolved];
  } else if (details.isDirectory()) {
    files = (await readdir(resolved, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && isWorkflowFile(entry.name))
      .map((entry) => path.join(resolved, entry.name))
      .sort();
  } else {
    throw new Error(`workflow path is neither a file nor directory: ${resolved}`);
  }

  if (files.length === 0) {
    throw new Error(`no .yml or .yaml workflows found in ${resolved}`);
  }

  return Promise.all(
    files.map(async (file) => {
      const displayFile = path.relative(repo, file).replaceAll(path.sep, "/") || path.basename(file);
      return {
        file: displayFile,
        workflow: parseWorkflow(await readFile(file, "utf8"), displayFile),
      };
    }),
  );
}
