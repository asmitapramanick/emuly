import test from "node:test";
import assert from "node:assert/strict";
import { AGENT_DEVICE_VERSION } from "./agent-device-version.ts";
import { skillFile } from "./agent-runbook.ts";

const base = "https://emuly.example";

test("the served skill offers agent-device at the pinned version, with every token replaced", () => {
  const main = skillFile("SKILL.md", base);
  assert.ok(main, "SKILL.md is served");
  assert.ok(main.includes("references/tasks/agent-device.md"));
  assert.doesNotMatch(main, /\{\{|\}\}/);
  assert.ok(main.includes(base));
  const skill = skillFile("references/tasks/agent-device.md", base);
  assert.ok(skill, "the agent-device file is served");
  assert.doesNotMatch(skill, /\{\{|\}\}/);
  assert.ok(skill.includes("https://agent-device.dev/"));
  assert.ok(skill.includes(`npm install -g agent-device@${AGENT_DEVICE_VERSION}`));
  assert.ok(skill.includes(`pnpm add -g agent-device@${AGENT_DEVICE_VERSION}`));
  assert.ok(skill.includes(`bun add -g agent-device@${AGENT_DEVICE_VERSION}`));
  assert.doesNotMatch(skill, /agent-device@latest/);
});

test("an unlisted file is null, so a route can answer 404", () => {
  assert.equal(skillFile("references/missing.md", base), null);
  assert.equal(skillFile("../package.json", base), null);
});
