import test from "node:test";
import assert from "node:assert/strict";
import { crossOrigin } from "./origin.ts";

const req = (headers: Record<string, string>) => new Request("https://emuly.dev/v1/phones", { method: "POST", headers });
const same = "https://emuly.dev", other = "https://evil.example";

// Every route calls crossOrigin; route tests keep one smoke assert that the guard is applied.
test("crossOrigin: only an agent key may omit Origin; another origin or a cross-site fetch fails for every caller", () => {
  const cases: [Record<string, string>, "session" | "agent" | undefined, { requireOrigin?: boolean } | undefined, boolean][] = [
    [{}, "session", undefined, true],
    [{}, undefined, undefined, true],
    [{}, "agent", undefined, false],
    [{}, "agent", { requireOrigin: true }, true],
    [{ origin: same }, "session", undefined, false],
    [{ origin: same }, "agent", { requireOrigin: true }, false],
    [{ origin: other }, "session", undefined, true],
    [{ origin: other }, "agent", undefined, true],
    [{ origin: same, "sec-fetch-site": "cross-site" }, "agent", undefined, true],
    [{ "sec-fetch-site": "cross-site" }, "agent", undefined, true],
  ];
  for (const [headers, kind, options, refused] of cases) {
    assert.equal(crossOrigin(req(headers), kind, options), refused, JSON.stringify([headers, kind, options]));
  }
});
