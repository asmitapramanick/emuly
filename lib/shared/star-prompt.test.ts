import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "../data/async-database.ts";
import { migrateHosted } from "../data/hosted-migrations.ts";
import { GAP_MS, MAX_SHOWS, saveStarPrompt, starPrompt } from "./star-prompt.ts";

const DAY = 86_400_000;
const CREATED = Date.parse("2026-12-01T00:00:00Z");

async function fixture() {
  const database = createClient({ url: "file::memory:" });
  await migrateHosted(database);
  const at = new Date(CREATED).toISOString();
  await database.execute({ sql: `INSERT INTO users (id, github_id, login, token_cipher, token_scopes, created_at, last_seen_at)
    VALUES (1, 1, 'octo', x'00', 'codespace', ?, ?)`, args: [at, at] });
  return database;
}

test("star toast: not on the first day, then once every 3 days, at most 3 times", async () => {
  const database = await fixture();
  try {
    assert.equal(await starPrompt(database, 1, CREATED + DAY / 2), false, "first day");
    let now = CREATED + DAY;
    for (let show = 1; show <= MAX_SHOWS; show++) {
      assert.equal(await starPrompt(database, 1, now), true, `show ${show} is due`);
      await saveStarPrompt(database, 1, "shown", now);
      await saveStarPrompt(database, 1, "closed", now);
      assert.equal(await starPrompt(database, 1, now + GAP_MS - 1), false, "waits 3 days");
      now += GAP_MS;
    }
    assert.equal(await starPrompt(database, 1, now + 100 * DAY), false, "stops after 3 shows");
  } finally { database.close(); }
});

test("star toast: a click on Star ends it for good, and the stream quality stays", async () => {
  const database = await fixture();
  try {
    await database.execute("INSERT INTO display_settings (user_id, stream_quality) VALUES (1, 'sharp')");
    await saveStarPrompt(database, 1, "shown", CREATED + DAY);
    await saveStarPrompt(database, 1, "starred", CREATED + DAY);
    assert.equal(await starPrompt(database, 1, CREATED + 100 * DAY), false);
    const row = (await database.execute("SELECT stream_quality FROM display_settings WHERE user_id = 1")).rows[0]!;
    assert.equal(row.stream_quality, "sharp");
  } finally { database.close(); }
});
