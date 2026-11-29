import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "../data/async-database.ts";
import { migrateHosted } from "../data/hosted-migrations.ts";
import { loadAccountUsage } from "./account-usage.ts";
import type { BillingResult } from "./github-billing.ts";

async function seededDatabase(plan: string | null) {
  const client = createClient({ url: "file::memory:" });
  await migrateHosted(client);
  await client.execute(`INSERT INTO users (id, github_id, login, name, token_cipher, token_scopes, created_at, last_seen_at)
    VALUES (7, 123, 'octo', 'Octo', X'00', 'codespace', '2026-01-01', '2026-01-01')`);
  if (plan) await client.execute({ sql: "INSERT INTO billing_settings (user_id, plan_name) VALUES (7, ?)", args: [plan] });
  const sql: string[] = [];
  let pending = 0, maxPending = 0;
  const counted = {
    async execute(query: { sql: string; args?: unknown[] } | string) {
      sql.push(typeof query === "string" ? query : query.sql);
      pending += 1; maxPending = Math.max(maxPending, pending);
      try { return await client.execute(query as never); } finally { pending -= 1; }
    },
  };
  return { client, database: counted as never, sql, maxPending: () => maxPending };
}

const billing = (plan: string | null): BillingResult => ({ usage: null, plan, checkedAt: 0, unavailable: null });
const user = { id: 7, login: "octo" };

test("a dashboard load with an unchanged plan does no Turso write and runs the reads together", async () => {
  const db = await seededDatabase("pro");
  try {
    let billingStartedWhileReading = false;
    const result = await loadAccountUsage(db.database, async () => {
      billingStartedWhileReading = db.sql.some(text => text.includes("FROM billing_settings WHERE"));
      return billing("pro");
    }, user, () => 0);
    assert.equal(db.sql.filter(text => text.trimStart().startsWith("INSERT")).length, 0, "same plan, no upsert");
    assert.ok(billingStartedWhileReading, "the GitHub billing read does not wait for the billing_settings read");
    assert.ok(db.maxPending() >= 4, "the Turso reads overlap");
    assert.equal(result.usage.plan, "pro");
  } finally {
    db.client.close();
  }
});

test("a changed plan is written, and this page already shows the new plan's allowance", async () => {
  const db = await seededDatabase("free");
  try {
    const result = await loadAccountUsage(db.database, async () => billing("pro"), user, () => 0);
    assert.equal(db.sql.filter(text => text.trimStart().startsWith("INSERT INTO billing_settings")).length, 1);
    assert.equal(result.usage.plan, "pro");
    assert.equal(result.usage.storage_included, 20);
    assert.equal(result.usage.allowance_core_hours, 180);
    const stored = await db.client.execute("SELECT plan_name FROM billing_settings WHERE user_id = 7");
    assert.equal(stored.rows[0]?.plan_name, "pro");
  } finally {
    db.client.close();
  }
});
