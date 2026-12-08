import { test } from "node:test";
import assert from "node:assert/strict";
import { clientVersions, keyOutdated } from "./client-outdated.ts";

test("clientVersions reads only well-formed CLI and skill versions", () => {
  const read = (h: Record<string, string>) => clientVersions(new Headers(h));
  assert.deepEqual(read({ "x-emuly-client": "cli/abc1234", "x-emuly-skill": "0123456789ab" }), { cli: "abc1234", skill: "0123456789ab" });
  assert.deepEqual(read({ "x-emuly-skill": "2026-12-06.4" }), { cli: null, skill: "2026-12-06.4" }, "old skills sent a date");
  assert.deepEqual(read({ "x-emuly-client": "cli/unknown", "x-emuly-skill": "<script>" }), { cli: null, skill: null });
  assert.deepEqual(read({}), { cli: null, skill: null });
});

test("keyOutdated: no stored version is old, a differing version is old, an unknown live version is ignored", () => {
  const live = { cli: "bbbbbbb", skill: "bbbbbbbbbbbb" };
  assert.equal(keyOutdated({ cli_version: null, skill_version: null }, live), true);
  assert.equal(keyOutdated({ cli_version: "bbbbbbb", skill_version: null }, live), false);
  assert.equal(keyOutdated({ cli_version: "aaaaaaa", skill_version: "bbbbbbbbbbbb" }, live), true);
  assert.equal(keyOutdated({ cli_version: null, skill_version: "2026-12-06.4" }, live), true, "a date is always older than a hash");
  assert.equal(keyOutdated({ cli_version: "aaaaaaa", skill_version: null }, { cli: null, skill: live.skill }), false,
    "without a live CLI hash the CLI is not compared");
});
