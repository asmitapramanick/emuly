import { test } from "node:test";
import assert from "node:assert/strict";
import { openPhone } from "./open-phone.ts";

test("open_phone gives the full phone link and the phone page's one-line window commands", () => {
  const open = openPhone("https://emuly.test/", "phone-copper-robin");
  assert.equal(open.browser_url, "https://emuly.test/app/phones/phone-copper-robin");
  assert.equal(open.window.unix, "curl -fsSL https://emuly.test/open/phone-copper-robin.sh | sh");
  assert.equal(open.window.windows, `powershell -ExecutionPolicy Bypass -c "irm https://emuly.test/open/phone-copper-robin.ps1 | iex"`);
});
