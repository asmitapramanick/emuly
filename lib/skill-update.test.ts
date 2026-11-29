import { test } from "node:test";
import assert from "node:assert/strict";
import { skillUpdate, withSkillUpdate } from "./skill-update.ts";
import { skillFile, skillVersion } from "./agent-runbook.ts";

const base = "https://emuly.test/";
const listWith = (header?: string) => new Request("https://emuly.test/v1/phones", { headers: header ? { "X-Emuly-Skill": header } : {} });

test("a current skill gets no hint; an old, missing or bad version gets the update commands", () => {
  const latest = skillVersion();
  assert.equal(skillUpdate(listWith(latest), latest, base, "emuly-playbook"), null);

  const old = skillUpdate(listWith("000000000000"), latest, base, "emuly-playbook")!;
  assert.equal(old.installed, "000000000000");
  assert.equal(old.latest, latest);
  assert.equal(old.with_node, "npx skills add https://emuly.test -g -a <your agent id> -y");
  assert.match(old.without_node, /https:\/\/emuly\.test\/\.well-known\/skills\/index\.json/);
  assert.match(old.message, /once in this chat/);

  assert.equal(skillUpdate(listWith(), latest, base, "emuly-playbook")!.installed, null);
  assert.equal(skillUpdate(listWith("x; rm -rf /"), latest, base, "emuly-playbook")!.installed, null);
  assert.equal(skillUpdate(undefined, latest, base, "emuly-playbook")!.installed, null);
});

test("the served skill names its own version, so the agent sends the version it has", () => {
  assert.match(skillVersion(), /^[0-9a-f]{12}$/);
  assert.ok(skillFile("SKILL.md", base)!.includes(`X-Emuly-Skill: ${skillVersion()}`));
  assert.ok(skillFile("references/machine/linux.md", base)!.includes(`X-Emuly-Skill: ${skillVersion()}`));
});

const reply = (body: unknown, type = "application/json") => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 409, headers: { "content-type": type } });
const call = (header?: string) => new Request("https://emuly.test/v1/phones/p-1/adb", { method: "POST", headers: header ? { "X-Emuly-Skill": header } : {} });

test("any /v1 reply tells an old skill, once per reply, and leaves other callers alone", async () => {
  const latest = skillVersion();
  const old = await withSkillUpdate(reply({ error: "busy" }), call("000000000000"), latest, base, "emuly-playbook");
  assert.equal(old.status, 409);
  const body = await old.json();
  assert.equal(body.error, "busy");
  assert.equal(body.skill_update.installed, "000000000000");

  for (const response of [
    await withSkillUpdate(reply({ error: "busy" }), call(latest), latest, base, "emuly-playbook"),
    await withSkillUpdate(reply({ error: "busy" }), call(), latest, base, "emuly-playbook"),
  ]) assert.equal((await response.json()).skill_update, undefined);

  const listed = await withSkillUpdate(reply({ phones: [], skill_update: { latest: "kept" } }), call("000000000000"), latest, base, "emuly-playbook");
  assert.equal((await listed.json()).skill_update.latest, "kept");
  const png = reply("PNG", "image/png");
  assert.equal(await withSkillUpdate(png, call("000000000000"), latest, base, "emuly-playbook"), png);
});

test("every skill call sends the version header, not only the phone list", () => {
  for (const os of ["linux", "macos", "windows"]) {
    const text = skillFile(`references/machine/${os}.md`, base)!;
    assert.ok(!/-H "\$auth"(?! -H "\$skill")/.test(text), `${os}: a curl call without the skill header`);
  }
  assert.ok(skillFile("references/machine/windows.md", base)!.includes(`"X-Emuly-Skill" = "${skillVersion()}"`));
});
