import assert from "node:assert/strict";
import { test } from "node:test";
import type { Phone } from "./phones.ts";
import { viewVersion } from "./view-version.ts";

const phone = { id: "phone-aaaa", name: "a", state: "stopped", last_activity_at: null, keeping: 0 } as unknown as Phone;

test("the view version ignores last_activity_at and key order", () => {
  const base = viewVersion([phone], null);
  assert.equal(viewVersion([{ ...phone, last_activity_at: "2026-11-08" }], null), base);
  const reordered = Object.fromEntries(Object.entries(phone).reverse()) as unknown as Phone;
  assert.equal(viewVersion([reordered], null), base);
  assert.equal(viewVersion([{ ...phone, keeping: BigInt(0) as unknown as number }], null), base, "a bigint column hashes like a number");
});

test("the view version changes with the phone state and the sync error", () => {
  const base = viewVersion([phone], null);
  assert.notEqual(viewVersion([{ ...phone, state: "running" }], null), base);
  assert.notEqual(viewVersion([phone], { kind: "other", message: "m" }), base);
  assert.notEqual(viewVersion([], null), base);
});
