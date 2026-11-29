import { test } from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { createClient } from "../data/async-database.ts";
import { migrateHosted } from "../data/hosted-migrations.ts";
import { contexts, open, openWithKey, seal } from "./crypto-core.ts";
import { reencryptAll } from "./reencrypt.ts";

const newKey = () => randomBytes(32).toString("base64");

function legacySeal(plain: string, key: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "base64"), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ct]);
}

test("rotation re-encrypts old-key and legacy values in users and webhooks with the new key only", async () => {
  const client = createClient({ url: "file::memory:" });
  try {
    await migrateHosted(client);
    const [current, old] = [newKey(), newKey()];
    await client.execute({ sql: `INSERT INTO users (id, github_id, login, token_cipher, refresh_cipher, token_scopes, created_at, last_seen_at)
      VALUES (1, 77, 'synthetic', ?, ?, '', '2026-01-01', '2026-01-01')`,
      args: [seal("access", old, contexts.githubAccess(77)), legacySeal("refresh", old)] });
    await client.execute({ sql: `INSERT INTO users (id, github_id, login, token_cipher, token_scopes, created_at, last_seen_at)
      VALUES (2, 78, 'fresh', ?, '', '2026-01-01', '2026-01-01')`, args: [seal("current", current, contexts.githubAccess(78))] });
    await client.execute({ sql: `INSERT INTO webhooks (id, user_id, url, events, secret_cipher, created_at)
      VALUES ('wh_1', 1, 'https://hooks.test/in', '[]', ?, '2026-01-01')`, args: [seal("whsec", old, contexts.webhookSecret("wh_1"))] });
    const oldWebhook = (await client.execute("SELECT secret_cipher FROM webhooks")).rows[0]!.secret_cipher;
    // open tries the current key first, then the old key; the current key alone cannot open an old box.
    assert.throws(() => open(new Uint8Array(oldWebhook as ArrayBuffer), [current], contexts.webhookSecret("wh_1")));
    assert.equal(openWithKey(new Uint8Array(oldWebhook as ArrayBuffer), [current, old], contexts.webhookSecret("wh_1")).keyIndex, 1);

    const first = await reencryptAll(client, [current, old]);
    assert.deepEqual(first, { checked: 4, updated: 3, failed: [] });

    const rows = (await client.execute("SELECT id, token_cipher, refresh_cipher FROM users ORDER BY id")).rows;
    const box = (value: unknown) => new Uint8Array(value as ArrayBuffer);
    assert.equal(open(box(rows[0]!.token_cipher), [current], contexts.githubAccess(77)), "access");
    assert.equal(open(box(rows[0]!.refresh_cipher), [current], contexts.githubRefresh(77)), "refresh");
    assert.equal(box(rows[0]!.refresh_cipher)[0], 2);
    assert.equal(open(box(rows[1]!.token_cipher), [current], contexts.githubAccess(78)), "current");
    const webhook = (await client.execute("SELECT secret_cipher FROM webhooks")).rows[0]!;
    assert.equal(open(box(webhook.secret_cipher), [current], contexts.webhookSecret("wh_1")), "whsec");

    assert.deepEqual(await reencryptAll(client, [current]), { checked: 4, updated: 0, failed: [] });
    const unknown = await reencryptAll(client, [newKey()]);
    assert.equal(unknown.failed.length, 4);

    // Every *_cipher column in the migrated schema must be one that rotation reads. When this
    // fails, add the column to lib/auth/reencrypt.ts and seed a row for it above.
    const sealed = new Set<string>();
    const tables = (await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows;
    for (const { name } of tables) {
      for (const column of (await client.execute(`PRAGMA table_info(${String(name)})`)).rows) {
        if (String(column.name).endsWith("_cipher")) sealed.add(`${String(name)}.${String(column.name)}`);
      }
    }
    assert.deepEqual([...new Set(unknown.failed.map(label => label.split(" ")[0]))].sort(), [...sealed].sort());
  } finally {
    client.close();
  }
});

