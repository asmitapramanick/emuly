import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fakeTools } from "./fake-cli-tools.ts";

test("doctor distinguishes granted scopes, missing scope and API errors", () => {
  const directory = mkdtempSync(join(tmpdir(), "emuly-cli-"));
  try {
    const preload = fakeTools(directory, { gh: `const args = process.argv.slice(2).join(" ");
const scope = process.env.TEST_SCOPE;
if (args === "--version") console.log("gh version 2.104.0");
else if (args === "auth status") process.exit(0);
else if (args === "auth token") console.log("test-token");
else if (args === "api user --jq .login") console.log("octocat");
else if (args === "api -i user") {
  if (scope === "network") { console.error("network unavailable"); process.exit(1); }
  console.log("X-OAuth-Scopes: repo, " + scope);
  console.log("{}");
} else process.exit(99);
` });
    for (const scope of ["codespace", "gist", "network"]) {
      const result = spawnSync(process.execPath, [...preload, resolve("bin/emuly.mjs"), "doctor"], {
        encoding: "utf8", env: { ...process.env, GH_TOKEN: "", GITHUB_TOKEN: "", EMULY_DB: join(directory, "test.db"), TEST_SCOPE: scope },
      });
      const output = result.stdout + result.stderr;
      assert.match(output, /octocat \(active account/);
      assert.equal(result.status, scope === "codespace" ? 0 : 1, output);
      if (scope === "gist") assert.match(output, /lacks the codespace scope/);
      if (scope === "network") {
        assert.match(output, /network unavailable/);
        assert.doesNotMatch(output, /lacks the codespace scope/);
      }
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
