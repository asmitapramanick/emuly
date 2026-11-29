import { test } from "node:test";
import assert from "node:assert/strict";
import { githubAuthorizeUrl } from "./github-authorize.ts";

test("sign-in asks GitHub for the codespace scope only, with no billing scope", () => {
  for (const switchAccount of [false, true]) {
    const url = githubAuthorizeUrl({ clientId: "c1", baseUrl: "https://emuly.test", state: "s1", switchAccount });
    assert.deepEqual(url.searchParams.getAll("scope"), ["codespace"]);
    assert.doesNotMatch(url.search, /billing/);
    assert.equal(url.searchParams.get("redirect_uri"), "https://emuly.test/auth/callback");
    assert.equal(url.searchParams.get("prompt"), switchAccount ? "select_account" : null);
  }
});
