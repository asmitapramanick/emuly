import { test } from "node:test";
import assert from "node:assert/strict";
import { openPhone, tellUser } from "./open-phone.ts";

test("open_phone gives the full phone link and the phone page's one-line window commands", () => {
  const open = openPhone("https://emuly.test/", "phone-copper-robin");
  assert.equal(open.browser_url, "https://emuly.test/app/phones/phone-copper-robin");
  assert.equal(open.window.unix, "curl -fsSL https://emuly.test/open/phone-copper-robin.sh | sh");
  assert.equal(open.window.windows, `powershell -ExecutionPolicy Bypass -c "irm https://emuly.test/open/phone-copper-robin.ps1 | iex"`);
});

test("tell_user is one text with both window commands, native first, then the browser link", () => {
  const open = openPhone("https://emuly.test/", "phone-copper-robin");
  assert.equal(Object.keys(open)[0], "tell_user");
  assert.equal(open.tell_user, tellUser("https://emuly.test/", "phone-copper-robin"));
  const native = open.tell_user.indexOf(open.window.windows);
  assert.ok(native > 0 && open.tell_user.includes(open.window.unix));
  assert.ok(open.tell_user.indexOf(open.browser_url) > native);
});
