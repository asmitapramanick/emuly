// Runs wrangler for the edge Worker.
// - SKILL_VERSION: this release's skill hash, so the Worker gives the same skill_update hints as Emuly.
// - EDGE_KV_ID and EDGE_TURSO_URL come from the shell environment and go into a git-ignored copy of
//   wrangler.toml, so account IDs and database hosts stay out of the repository.
// Usage: EDGE_KV_ID=… EDGE_TURSO_URL=https://….turso.io node workers/edge/deploy.mjs <beta|local> [deploy|dev] [more wrangler args]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const [envName = "beta", command = "deploy", ...rest] = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const { EDGE_KV_ID: kvId = "", EDGE_TURSO_URL: tursoUrl = "" } = process.env;
if (envName !== "local" && (!/^[0-9a-f]{32}$/.test(kvId) || !/^https:\/\/[\w.-]+$/.test(tursoUrl))) {
  console.error("Set EDGE_KV_ID (the KV namespace id) and EDGE_TURSO_URL (https://<database>.turso.io)."); process.exit(1);
}
const version = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "-e",
  "import('./lib/agent-runbook.ts').then(m => process.stdout.write(m.skillVersion()))"], { cwd: root, encoding: "utf8" });
if (version.status !== 0 || !/^[0-9a-f]{12}$/.test(version.stdout)) { console.error(version.stderr || "No skill version"); process.exit(1); }
const config = join(here, ".wrangler.generated.toml");
writeFileSync(config, readFileSync(join(here, "wrangler.toml"), "utf8").replaceAll("EDGE_KV_ID", kvId));
const vars = ["--var", `SKILL_VERSION:${version.stdout}`, ...(tursoUrl ? ["--var", `TURSO_URL:${tursoUrl}`] : [])];
const result = spawnSync("pnpm", ["dlx", "wrangler@4", command, "--config", config, "--env", envName, ...vars, ...rest],
  { cwd: here, stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
