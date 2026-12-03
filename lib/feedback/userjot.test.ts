import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { parseFeedback, signIdentity, submitFeedback, userJotConfig } from "./userjot.ts";

const user = { id: 7, login: "octo", name: "Ada Lovelace", avatarUrl: "https://avatars.example/7" };
const config = { projectId: "proj_1", secret: "s3cret", apiToken: "uj_live_x", boardId: "board_1", bugBoardId: "bugs_1" };

test("no project id turns UserJot off", () => {
  assert.equal(userJotConfig({}), null);
  assert.equal(userJotConfig({ EMULY_USERJOT_PROJECT_ID: "p", EMULY_USERJOT_SECRET: " " })?.secret, undefined);
});

test("the identity token is a valid HS256 JWT with the claims UserJot needs", () => {
  const token = signIdentity(user, config, 1_700_000_000_000)!;
  const [head, body, sig] = token.split(".");
  assert.equal(sig, createHmac("sha256", "s3cret").update(`${head}.${body}`).digest("base64url"));
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  assert.deepEqual({ sub: claims.sub, iss: claims.iss, aud: claims.aud, life: claims.exp - claims.iat },
    { sub: "emuly-7", iss: "proj_1", aud: "userjot", life: 3600 });
  assert.equal(claims.firstName, "Ada");
  assert.equal(signIdentity(user, { projectId: "p" }), null);
});

test("feedback input is checked field by field", () => {
  assert.deepEqual(parseFeedback({ title: " Crash ", kind: "bug" }), { title: "Crash", body: "", kind: "bug" });
  assert.throws(() => parseFeedback({ title: "" }), { field: "title" });
  assert.throws(() => parseFeedback({ title: "x", kind: "rant" }), { field: "kind" });
});

test("submit syncs the member, then posts the request as that member", async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json(url.endsWith("/requests") ? { request: { id: "req_1", url: "https://f.example/p/1" } } : {});
  }) as typeof fetch;
  const result = await submitFeedback(user, { title: "Crash", body: "", kind: "bug" }, config, { fetchImpl });
  assert.deepEqual(result, { id: "req_1", url: "https://f.example/p/1" });
  assert.equal(calls[0].body.external_id, "emuly-7");
  assert.deepEqual(calls[1].body.author, { external_id: "emuly-7" });
  assert.equal(calls[1].body.board_id, "bugs_1");
});
