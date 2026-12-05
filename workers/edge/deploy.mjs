// Runs wrangler for the edge Worker with this release's skill version, so the Worker gives the same
// skill_update hints as Emuly. Usage: node workers/edge/deploy.mjs <beta|local> [deploy|dev] [more wrangler args]
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const [envName = "beta", command = "deploy", ...rest] = process.argv.slice(2);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const version = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "-e",
  "import('./lib/agent-runbook.ts').then(m => process.stdout.write(m.skillVersion()))"], { cwd: root, encoding: "utf8" });
if (version.status !== 0 || !/^[0-9a-f]{12}$/.test(version.stdout)) { console.error(version.stderr || "No skill version"); process.exit(1); }
const result = spawnSync("pnpm", ["dlx", "wrangler@4", command, "--env", envName, "--var", `SKILL_VERSION:${version.stdout}`, ...rest],
  { cwd: dirname(fileURLToPath(import.meta.url)), stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
