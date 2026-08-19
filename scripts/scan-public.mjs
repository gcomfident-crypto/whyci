import { execFileSync } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? process.cwd());
const patterns = [
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9_]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ["AWS access key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["OpenAI-style secret", /\bsk-[A-Za-z0-9_-]{32,}\b/],
  ["private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["local home path", /(?:\/home\/[A-Za-z0-9._-]+\/|\/Users\/[A-Za-z0-9._-]+\/|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\)/],
];

const output = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { cwd: root },
);
const files = output
  .toString("utf8")
  .split("\0")
  .filter(Boolean)
  .sort();
const findings = [];
let scanned = 0;

for (const file of files) {
  const absolute = path.join(root, file);
  const details = await stat(absolute);
  if (!details.isFile() || details.size > 1024 * 1024) {
    continue;
  }
  const buffer = await readFile(absolute);
  if (buffer.includes(0)) {
    continue;
  }
  const text = buffer.toString("utf8");
  scanned += 1;
  for (const [label, pattern] of patterns) {
    if (pattern.test(text)) {
      findings.push(`${file}: ${label}`);
    }
  }
  if (/[^\S\r\n]+$/m.test(text)) {
    findings.push(`${file}: trailing whitespace`);
  }
  if (text.length > 0 && !text.endsWith("\n")) {
    findings.push(`${file}: missing final newline`);
  }
}

if (findings.length > 0) {
  throw new Error(`public scan failed:\n${findings.map((finding) => `- ${finding}`).join("\n")}`);
}
process.stdout.write(`Public scan passed: ${scanned} text files checked.\n`);
