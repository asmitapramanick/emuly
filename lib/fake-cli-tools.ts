import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Fake command-line tools (gh, adb) for a CLI child process, on Windows and Linux.
 * Each tool is a Node script. A preload makes spawn("gh", ...) run `node gh.mjs ...`,
 * because Node spawn without a shell finds only .exe files on Windows, not .cmd or sh shims.
 * Returns the node arguments to put before the CLI script.
 */
export function fakeTools(directory: string, tools: Record<string, string>): string[] {
  const scripts: Record<string, string> = {};
  for (const [name, source] of Object.entries(tools)) {
    scripts[name] = join(directory, `${name}.mjs`);
    writeFileSync(scripts[name], source);
  }
  const preload = join(directory, "fake-tools-preload.cjs");
  writeFileSync(preload, `const childProcess = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");
const scripts = ${JSON.stringify(scripts)};
for (const method of ["spawn", "spawnSync"]) {
  const original = childProcess[method];
  childProcess[method] = (file, args, ...rest) => Object.hasOwn(scripts, file)
    ? original(process.execPath, [scripts[file], ...(Array.isArray(args) ? args : [])], ...(Array.isArray(args) ? rest : [args, ...rest]))
    : original(file, args, ...rest);
}
syncBuiltinESMExports();
`);
  return ["--require", preload];
}
