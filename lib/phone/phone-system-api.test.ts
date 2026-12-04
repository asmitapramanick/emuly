import { test } from "node:test";
import assert from "node:assert/strict";
import { createPhoneSystemApi, writableSystemView, WRITABLE_SYSTEM_WARNINGS } from "./phone-system-api.ts";
import { applyScript, certFileName, checkPem } from "../../phone/runner/system-write.mjs";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ==\n-----END CERTIFICATE-----\n";

test("a phone read has no writable-system fields or warnings while the flag is off", () => {
  assert.deepEqual(writableSystemView({ writable_system: 0 }), {});
  assert.deepEqual(writableSystemView({}), {});
  const on = writableSystemView({ writable_system: 1, writable_system_at: "2026-12-04T10:00:00.000Z" });
  assert.equal(on.writable_system, true);
  assert.equal(on.writable_system_since, "2026-12-04T10:00:00.000Z");
  assert.deepEqual(on.warnings, [...WRITABLE_SYSTEM_WARNINGS]);
});

test("the runner accepts one PEM certificate and refuses keys, bundles and large text", () => {
  assert.equal(checkPem(PEM), undefined);
  assert.match(checkPem("") ?? "", /required/);
  assert.match(checkPem("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n") ?? "", /exactly one/);
  assert.match(checkPem(PEM + PEM) ?? "", /exactly one/);
  assert.match(checkPem(PEM.replace("Q==", "Q==\n" + "A".repeat(17_000))) ?? "", /larger/);
  assert.equal(certFileName("9a5ba575"), "9a5ba575.0");
  assert.throws(() => certFileName("../x"));
  // The root script mounts over the APEX store, which Android 14+ reads, and reports success.
  assert.match(applyScript(), /\/apex\/com\.android\.conscrypt\/cacerts/);
  assert.match(applyScript(), /echo emuly-ok\n$/);
});

function setup(state = { state: "running", android_state: "ready" }) {
  const calls: { path: string; body?: Record<string, unknown> }[] = [];
  const sql: { sql: string; args: unknown[] }[] = [];
  let reply: Record<string, unknown> = { writable_system: true, changed: true, restarting: true };
  const api = createPhoneSystemApi({
    user: async () => ({ id: 1, authKind: "agent" }),
    phone: async (_user, id) => id === "p1" ? { id, ...state } : undefined,
    runner: async (_user, _id, path, body) => { calls.push({ path, body }); return { codespaceName: "c", response: Response.json(reply) }; },
    database: () => ({ execute: async (statement: { sql: string; args: unknown[] }) => { sql.push(statement); return { rowsAffected: 1 }; } }) as never,
    clock: () => Date.parse("2026-12-04T10:00:00.000Z"),
  });
  return { api, calls, sql, setReply: (value: Record<string, unknown>) => { reply = value; } };
}

test("writable on restarts Android under a new boot attempt and returns the warnings", async () => {
  const { api, calls, sql } = setup();
  const response = await api.writableOn(new Request("https://emuly.test/v1/phones/p1/system/writable", { method: "POST" }), "p1");
  assert.equal(response.status, 202);
  const body = await response.json();
  assert.equal(body.restarting, true);
  assert.deepEqual(body.warnings, [...WRITABLE_SYSTEM_WARNINGS]);
  assert.deepEqual(calls[0], { path: "/system/writable", body: { on: true, attempt: "2026-12-04T10:00:00.000Z" } });
  assert.match(sql[0]!.sql, /android_state = CASE WHEN \? THEN 'booting'/);
  assert.deepEqual(sql[0]!.args.slice(0, 2), [1, "2026-12-04T10:00:00.000Z"]);
});

test("writable off returns no warnings", async () => {
  const { api, setReply } = setup();
  setReply({ writable_system: false, changed: true, restarting: true });
  const body = await (await api.writableOff(new Request("https://emuly.test/v1/phones/p1/system/writable", { method: "DELETE" }), "p1")).json();
  assert.equal(body.writable_system, false);
  assert.equal("warnings" in body, false);
});

test("system calls need a ready phone, and a cert install needs pem", async () => {
  const stopped = setup({ state: "stopped", android_state: "idle" });
  assert.equal((await stopped.api.writableOn(new Request("https://emuly.test/x", { method: "POST" }), "p1")).status, 409);
  assert.equal(stopped.calls.length, 0);
  const { api, calls } = setup();
  assert.equal((await api.writableOn(new Request("https://emuly.test/x", { method: "POST" }), "nope")).status, 404);
  const bad = await api.certInstall(new Request("https://emuly.test/x", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ pem: 5 }) }), "p1");
  assert.equal(bad.status, 400);
  assert.equal(calls.length, 0);
  const removeBad = await api.certRemove(new Request("https://emuly.test/x?name=../etc", { method: "DELETE" }), "p1");
  assert.equal(removeBad.status, 400);
});
