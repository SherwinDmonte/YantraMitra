/**
 * Secret-leak check (12.3.3): scans the whole git history (every commit, every branch)
 * and the working tree for API keys, database passwords and committed .env files.
 *
 * Matches are printed masked (first 4 characters only), so running this never reveals a
 * secret. Known test placeholders are allowed. Exit code 1 if anything is found.
 *
 * Usage (from the repository root):  npm run check:secrets
 */
import { execFileSync } from "node:child_process";

const PATTERNS = [
  ["Google / Gemini API key", /AIza[0-9A-Za-z_-]{35}/g],
  ["Tavily API key", /tvly-(?:dev-|prod-)?[A-Za-z0-9]{20,}/g],
  [
    "MongoDB URI with password",
    /mongodb(?:\+srv)?:\/\/[^\s:/@"'`]+:([^\s@"'`<>]{6,})@/g,
  ],
  [
    "JSON Web Token",
    /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  ],
  ["Private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  [
    "Hex secret assigned to a key variable",
    /(?:JWT_SECRET|INTERNAL_API_KEY)\s*=\s*[0-9a-f]{32,}/g,
  ],
];
// Values that are deliberately fake (tests, docs).
const ALLOWED = [
  /test-internal-key/,
  /test-jwt-secret/,
  /tvly-test-key/,
  /<password>/i,
  /\buser:pass@/,
];

const mask = (s) => `${s.slice(0, 4)}…(${s.length} chars)`;
const git = (args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 1024,
  });

const findings = [];

// 1. Every added line in history, with the commit and file it came from.
let commit = "";
let file = "";
for (const line of git([
  "log",
  "--all",
  "-p",
  "--no-color",
  "--unified=0",
]).split("\n")) {
  if (line.startsWith("commit ")) commit = line.slice(7, 15);
  else if (line.startsWith("+++ b/")) file = line.slice(6);
  else if (line.startsWith("+") && !line.startsWith("+++")) {
    for (const [name, rx] of PATTERNS) {
      for (const m of line.matchAll(rx)) {
        if (ALLOWED.some((a) => a.test(line))) continue;
        findings.push({
          where: `${commit} ${file}`,
          name,
          value: mask(m[1] ?? m[0]),
        });
      }
    }
  }
}

// 2. .env files ever added (only .env.example is allowed).
const added = git([
  "log",
  "--all",
  "--diff-filter=A",
  "--name-only",
  "--pretty=format:",
]);
for (const f of new Set(added.split("\n").filter(Boolean))) {
  if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example")) {
    findings.push({ where: f, name: ".env file committed", value: "-" });
  }
}

// 3. .env files must be ignored in the working tree.
for (const f of ["server/.env", "ai-service/.env", "client/.env"]) {
  try {
    git(["check-ignore", "-q", f]);
  } catch {
    findings.push({
      where: f,
      name: ".env file is not git-ignored",
      value: "-",
    });
  }
}

const commits = git(["rev-list", "--all", "--count"]).trim();
if (findings.length) {
  console.log(
    `FAIL  ${findings.length} possible secret(s) in ${commits} commits:`,
  );
  for (const f of findings)
    console.log(`  - ${f.name}: ${f.value}  [${f.where}]`);
  process.exit(1);
}
console.log(
  `PASS  no secrets found in ${commits} commits (all branches) or .env handling`,
);
