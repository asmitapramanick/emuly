import { test } from "node:test";
import assert from "node:assert/strict";
import { createLinks, LINK_LOST_MS, LINK_UNUSED_MS } from "../../phone/runner/links.mjs";

/** createLinks with a fake adb and the given listening ports. The prune timer is unref'd. */
function links(open: Set<number>) {
  const adb: string[][] = [];
  const made = createLinks({ adb: async (args: string[]) => { adb.push(args); return ""; }, booted: async () => true,
    listening: async () => open } as never);
  return { made, adb };
}

test("list and prune use the listening option: wait, open, lost, removed after LINK_LOST_MS", async () => {
  const open = new Set<number>();
  const { made, adb } = links(open);
  await made.add({ ports: [8081], route: "ssh" });
  assert.equal((await made.list()).links[0]?.listening, false);
  open.add(8081);
  assert.equal((await made.list()).links[0]?.listening, true);
  await made.prune(1_000); // Seen open.
  open.delete(8081);
  await made.prune(2_000); // Lost now.
  await made.prune(2_000 + LINK_LOST_MS - 1);
  assert.equal(made.count(), 1);
  await made.prune(2_000 + LINK_LOST_MS);
  assert.equal(made.count(), 0);
  assert.deepEqual(adb.at(-1), ["reverse", "--remove", "tcp:8081"]);
});

test("a link that never listened stays until LINK_UNUSED_MS after its create", async () => {
  const { made } = links(new Set());
  await made.add({ ports: [3000], route: "ssh" });
  const created = Date.parse((await made.list()).links[0]!.created_at);
  await made.prune(created + LINK_LOST_MS + 1);
  assert.equal(made.count(), 1);
  await made.prune(created + LINK_UNUSED_MS);
  assert.equal(made.count(), 0);
});
