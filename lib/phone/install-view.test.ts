import { test } from "node:test";
import assert from "node:assert/strict";
import { backstopDue, dashboardChanged, installForPanel, installPushOn, mergeLogRows, parseDashboardMessage } from "./install-view.ts";
import type { AppInstall } from "./phone-apps-contract.ts";

const install = (id: string): AppInstall => ({ id, source: "upload", filename: "a.apk", stage: "installing", bytesReceived: 1, totalBytes: 2, canCancel: false });
const idA = "11111111-1111-1111-1111-111111111111";
const idB = "22222222-2222-2222-2222-222222222222";

test("install push needs runner 42 and an events URL", () => {
  assert.equal(installPushOn(41, "https://x/events"), false);
  assert.equal(installPushOn(42, "https://x/events"), true);
  assert.equal(installPushOn(null, "https://x/events"), false);
  assert.equal(installPushOn(42, undefined), false);
});

test("dashboard message drops a bad install and keeps a good one", () => {
  const result = parseDashboardMessage({ version: 3, changeKey: "4.1", phones: [], installs: { p1: install(idA), p2: { id: "bad" } } });
  assert.deepEqual(result, { version: 3, changeKey: "4.1", installs: { p1: install(idA) }, links: {}, actions: [], display: null, log: [] });
  assert.deepEqual(parseDashboardMessage({ version: 1 }).installs, {});
  assert.throws(() => parseDashboardMessage({ installs: {} }));
});

test("dashboard message keeps a good links summary and drops a bad one", () => {
  const good = { links: [{ port: 3000, route: "ssh", open: true }], egress: { mode: "direct", port: null, lock: false, laptop_connected: null, udp: "open" } };
  const result = parseDashboardMessage({ version: 2, links: { p1: good, p2: { links: [{ port: 0, route: "ssh", open: true }], egress: good.egress } } });
  assert.deepEqual(result.links, { p1: good });
});

test("dashboard message keeps good agent actions and drops bad ones without hiding installs", () => {
  const tap = { id: 4, at: "t", action: { type: "tap", x: 1, y: 2 }, note: "Open menu" };
  const result = parseDashboardMessage({ version: 5, installs: { p1: install(idA) }, display: { width: 1080, height: 2400 },
    actions: [tap, { id: 5, at: "t", action: { type: "bad" } }, { id: "6", at: "t", action: { type: "text" } }, null] });
  assert.deepEqual(result.actions, [tap]);
  assert.deepEqual(result.display, { width: 1080, height: 2400 });
  assert.deepEqual(result.installs, { p1: install(idA) });
  const broken = parseDashboardMessage({ version: 5, actions: "nope", display: { width: -1, height: 2 } });
  assert.deepEqual([broken.actions, broken.display], [[], null]);
});

test("only a new version after the first message is a change", () => {
  assert.equal(dashboardChanged(undefined, 1), false);
  assert.equal(dashboardChanged(1, 1), false);
  assert.equal(dashboardChanged(1, 2), true);
});

test("panel install: no data, dismissed, new id", () => {
  assert.equal(installForPanel({}, "p1", null), undefined);
  assert.equal(installForPanel({ p1: install(idA) }, "p1", idA), null);
  assert.deepEqual(installForPanel({ p1: install(idB) }, "p1", idA), install(idB));
});

test("backstop runs only for an unfinished install after 60 s", () => {
  assert.equal(backstopDue(0, 120_000, "succeeded"), false);
  assert.equal(backstopDue(0, 59_999, "installing"), false);
  assert.equal(backstopDue(0, 60_000, "installing"), true);
});

test("dashboard message keeps good log rows and drops bad ones", () => {
  const row = { id: 7, time: "10:00:00 UTC", at: "2026-11-08T10:00:00Z", ok: true, error: false, parts: [{ type: "text", value: "Started" }] };
  const result = parseDashboardMessage({ version: 1, log: [row, { ...row, id: "8" }, { ...row, id: 9, parts: [{ type: "bold", value: "x" }] }, null] });
  assert.deepEqual(result.log, [row]);
  assert.deepEqual(parseDashboardMessage({ version: 1, log: "nope" }).log, []);
});

test("new log rows go on top, each id once, at most the limit", () => {
  const row = (id: number) => ({ id, time: "t", parts: [] });
  const current = [row(2), row(1)];
  assert.deepEqual(mergeLogRows(current, [row(4), row(3), row(2)], 3).map(item => item.id), [4, 3, 2]);
  assert.equal(mergeLogRows(current, [row(2)]), current, "nothing new keeps the same array");
});
