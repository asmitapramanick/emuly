import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "../data/async-database.ts";
import { migrateHosted } from "../data/hosted-migrations.ts";
import { createDeviceCode } from "../data/agents.ts";
import { AGENT_DEVICE_MESSAGE } from "./scope.ts";
import { approveDeviceRequest, denyDeviceRequest } from "./device-approval.ts";

const NOW = Date.parse("2026-06-01T00:00:00Z");

async function fixture() {
  const client = createClient({ url: "file::memory:" });
  await migrateHosted(client);
  await client.execute(`INSERT INTO users (id, github_id, login, token_cipher, token_scopes, created_at, last_seen_at)
    VALUES (1, 123, 'test-user', X'00', 'codespace', '2026-01-01', '2026-01-01')`);
  return client;
}

const rows = async (client: Awaited<ReturnType<typeof fixture>>) =>
  (await client.execute("SELECT status, user_id FROM agent_device_codes")).rows.map(row => ({ ...row }));

for (const [name, act, done] of [
  ["approve", approveDeviceRequest, "approved"],
  ["deny", denyDeviceRequest, "denied"],
] as const) {
  test(`an agent key cannot ${name} a device sign-in and nothing changes; a session can`, async () => {
    const client = await fixture();
    try {
      const { userCode } = await createDeviceCode(client, NOW);
      const before = await rows(client);
      assert.deepEqual(await act(client, { id: 1, authKind: "agent" }, userCode, NOW + 1_000),
        { ok: false, message: AGENT_DEVICE_MESSAGE });
      assert.deepEqual(await rows(client), before, "the request stays pending");
      assert.equal(before[0]!.status, "pending");

      const result = await act(client, { id: 1, authKind: "session" }, userCode, NOW + 2_000);
      assert.equal(result.ok, true);
      assert.equal((await rows(client))[0]!.status, done);
    } finally {
      client.close();
    }
  });
}
