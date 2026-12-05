import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { issueCommandTicket } from "./command-ticket.ts";
import { directPhoneKey } from "./phone-key.ts";
import { createNonceStore, signUploadTicket, verifyCommandTicket } from "../../phone/runner/direct-ticket.mjs";

const SECRET = "s".repeat(40);
const key = directPhoneKey("phone-a", SECRET)!;
const body = JSON.stringify({ args: ["shell", "echo", "hi"], timeout_s: 30, binary: false });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const input = { codespaceName: "phone-a", phoneId: "ph_a", userId: 7, keyId: 3, method: "POST" as const, path: "/adb", body };
const check = (ticket: string, over: Partial<{ codespace: string; method: string; path: string; bodySha256: string; now: number }> = {}, nonces = createNonceStore()) =>
  verifyCommandTicket(key, ticket, { codespace: "phone-a", method: "POST", path: "/adb", bodySha256: sha(body), nonces, ...over });

test("a command ticket opens one call: its route, its body, its phone, once, for 30 s", () => {
  const now = Date.now();
  const { ticket } = issueCommandTicket({ ...input, note: "tap login", idem: "k1" }, { secret: SECRET, now })!;
  const nonces = createNonceStore();
  const ok = check(ticket, {}, nonces);
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.userId, 7);
  assert.equal(ok.payload.keyId, 3);
  assert.equal(ok.payload.idem, "k1");
  assert.equal(check(ticket, {}, nonces).reason, "replay");
  assert.equal(check(ticket, { now: now + 31_000 }).reason, "expired");
  assert.equal(check(ticket, { codespace: "phone-b" }).reason, "phone");
  assert.equal(check(ticket, { method: "GET", path: "/ui" }).reason, "route");
  assert.equal(check(ticket, { path: "/adb?x=1" }).reason, "route");
  assert.equal(check(ticket, { bodySha256: sha(body.replace("hi", "rm")) }).reason, "body");
});

test("a command ticket refuses a route the edge does not serve, a wrong key and another ticket kind", () => {
  const { ticket } = issueCommandTicket({ ...input, method: "GET", path: "/direct/revoke", body: "" }, { secret: SECRET })!;
  assert.equal(check(ticket, { method: "GET", path: "/direct/revoke", bodySha256: sha("") }).reason, "route");
  const other = issueCommandTicket({ ...input, codespaceName: "phone-b" }, { secret: SECRET })!.ticket;
  assert.equal(check(other).reason, "signature");
  const upload = signUploadTicket(key, { codespace: "phone-a", args: [], files: [], nonce: "n".repeat(20), exp: Date.now() + 10_000 });
  assert.equal(check(upload).reason, "signature");
  assert.equal(issueCommandTicket(input, { secret: "short" }), undefined);
  assert.equal(issueCommandTicket({ ...input, codespaceName: "evil.example.com" }, { secret: SECRET }), undefined);
});
