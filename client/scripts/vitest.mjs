/**
 * Runs Vitest from the canonical working directory.
 *
 * On Windows, Vite treats "c:\..." and "C:\..." as different paths. Terminals that start
 * with a lowercase drive letter (VS Code, Git Bash) then make Vitest load itself twice and
 * every test file fails with "failed to find the current suite". Upper-casing the drive
 * letter before starting Vitest avoids that.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const canonical = (p) =>
  process.platform === 'win32' ? p.replace(/^[a-z]:/, (drive) => drive.toUpperCase()) : p;
const cwd = canonical(process.cwd());
// The Vitest entry point too: it must be loaded from the same (canonical) path as the tests.
const vitest = canonical(
  fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url)),
);
const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], {
  cwd,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
