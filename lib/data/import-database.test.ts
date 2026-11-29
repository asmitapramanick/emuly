import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "./async-database.ts";
import { migrateHosted } from "./hosted-migrations.ts";
import { importDatabase } from "./import-database.ts";
import { insertSession, readSession } from "../auth/session-store.ts";

test("import copies users, sessions and token ciphers byte for byte, and refuses a target that is not empty", async () => {
  const source = createClient({ url: "file::memory:" });
  const target = createClient({ url: "file::memory:" });
  try {
    await migrateHosted(source);
    await migrateHosted(target);
    for (const id of [1, 2]) await source.execute({ sql: `INSERT INTO users
      (id, github_id, login, token_cipher, token_scopes, created_at, last_seen_at)
      VALUES (?, ?, 'fixture', ?, 'codespace', '2026-11-01', '2026-11-01')`, args: [id, id, Buffer.from([id, 0, 255])] });
    const session = await insertSession(source, 1);
    const counts = await importDatabase(source, target);
    assert.equal(counts.users, 2);
    assert.equal((await readSession(target, session.value))?.userId, 1);
    const cipher = async (database: typeof source) => (await database.execute("SELECT hex(token_cipher) AS cipher FROM users WHERE id = 2")).rows[0].cipher;
    assert.equal(await cipher(target), await cipher(source));
    await assert.rejects(importDatabase(source, target), /empty/);
  } finally {
    source.close();
    target.close();
  }
});
