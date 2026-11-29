// Test fixture for the install-push browser test, on the LOCAL dev database only.
// Usage: node --experimental-strip-types fixture.ts setup|teardown
import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";
import { randomId, sha256 } from "file:///C:/Users/ASUS/code/phonelink/lib/auth/crypto-core.ts";

const db = new DatabaseSync("C:/Users/ASUS/code/phonelink/.data/phonelink.db");
const USER = 3, OTHER = 2;
const PHONES = [
  ["phone-push-new", USER, "push-new-cs", "running", "ready", 42],
  ["phone-push-old", USER, "push-old-cs", "running", "ready", 41],
  ["phone-push-stop", USER, "push-stop-cs", "stopped", "idle", 42],
  ["phone-push-other", OTHER, "push-other-cs", "running", "ready", 42],
] as const;

function teardown() {
  for (const [id] of PHONES) {
    db.prepare("DELETE FROM phone_app_installs WHERE phone_id = ?").run(id);
    db.prepare("DELETE FROM events WHERE phone_id = ?").run(id);
    db.prepare("DELETE FROM phones WHERE id = ?").run(id);
  }
  db.prepare("DELETE FROM sessions WHERE id LIKE 'e2e%' OR created_at = '2026-11-29T00:00:00.e2e'").run();
}

if (process.argv[2] === "teardown") { teardown(); console.log("teardown done"); }
else {
  teardown();
  const now = new Date().toISOString();
  for (const [id, user, cs, state, android, runner] of PHONES) {
    db.prepare(`INSERT INTO phones (id, user_id, codespace_name, repo_full_name, machine, state, android_state, runner_version,
      created_at, idle_timeout_min, last_activity_at) VALUES (?, ?, ?, 'codewarnab/emuly', 'basicLinux32gb', ?, ?, ?, ?, 240, ?)`)
      .run(id, user, cs, state, android, runner, now, now);
  }
  // No GitHub sync during the test: these codespaces do not exist on GitHub.
  db.prepare(`INSERT INTO user_syncs (user_id, next_at) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET next_at = excluded.next_at, error = NULL`)
    .run(USER, 9e15);
  const value = randomId();
  db.prepare("INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, '2026-11-29T00:00:00.e2e', ?)")
    .run(sha256(value), USER, new Date(Date.now() + 86_400_000).toISOString());
  writeFileSync(new URL("./session.txt", import.meta.url), value);
  console.log("setup done");
}
