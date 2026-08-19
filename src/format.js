function icon(pass) {
  return pass ? "✓" : "✗";
}

function formatFileTrace(file) {
  const suffix = file.trace.length
    ? ` (${file.trace.map((item) => `${item.pattern} → ${item.effect}`).join(", ")})`
    : "";
  return `      ${icon(file.included)} ${file.path}${suffix}`;
}

export function formatHuman(report) {
  const lines = [
    `WhyCI · ${report.event.name}${report.event.activity ? `/${report.event.activity}` : ""} on ${report.event.branch} · ${report.changes.files.length} changed file${report.changes.files.length === 1 ? "" : "s"}`,
    `Changes: ${report.changes.source.kind === "explicit" ? "explicit CLI input" : `${report.changes.source.mode} Git diff ${report.changes.source.range}`}`,
    "",
  ];

  for (const workflow of report.workflows) {
    lines.push(
      `${icon(workflow.triggers)} ${workflow.name} (${workflow.file}) — ${workflow.triggers ? "WILL RUN" : "SKIPPED"}`,
    );
    for (const [label, check] of Object.entries(workflow.checks)) {
      lines.push(`  ${icon(check.pass)} ${label}: ${check.reason}`);
      if (label === "paths" && check.files) {
        lines.push(...check.files.map(formatFileTrace));
      }
    }
    for (const warning of workflow.warnings) {
      lines.push(`  ⚠ ${warning.message}`);
    }
    lines.push("");
  }

  lines.push(
    `Summary: ${report.summary.run} will run, ${report.summary.skip} skipped, ${report.summary.total} total.`,
  );
  return lines.join("\n");
}
