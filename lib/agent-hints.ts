import { createHash } from "node:crypto";

/**
 * Hints on success: advice when an agent works the slow way (docs/agent-experience-plan.md, Phase 2).
 *
 * A hint never changes the status, the body's own fields or the error code. It only adds:
 * - On a binary reply (a PNG): `X-Emuly-Hint` and `X-Emuly-Hint-Message` headers, at once.
 * - On the caller's next JSON object reply: a `hints` list. Agents save PNGs with `-o` and rarely
 *   read headers, so the hint is also owed and sent with the next JSON reply they parse.
 *
 * Rules:
 * - Only agent keys get hints. The browser (session cookie) gets none.
 * - `X-Emuly-Hints: off` turns them off (some tools pay per token).
 * - The same hint goes into JSON at most once per caller per 10 minutes.
 *
 * Owed hints live in memory, in this function instance. That adds no network trip. When the next
 * call lands on another instance the hint is missed, which costs nothing; the next slow call owes it again.
 *
 * To add a hint: add a row to HINTS and a rule to `triggerOf`.
 */

export const HINTS = {
  use_screenshot_route: "Screenshots: GET /v1/phones/<id>/screenshot?scale=0.5 - same screen, ~1/4 of the image tokens, "
    + "shared within 1 s. Drop scale for a full-size picture for the user.",
} as const;
export type HintCode = keyof typeof HINTS;
export type Hint = { code: HintCode; message: string };

const RESEND_MS = 10 * 60_000;
const MAX_CALLERS = 5_000;
const BODY_LIMIT = 64 * 1024;

/** Adds hint headers or a `hints` field to a /v1 reply. Returns the same response when there is nothing to add. */
export type HintBox = { apply(response: Response, request: Request): Promise<Response> };

export function createHintBox(now: () => number = Date.now): HintBox {
  // caller -> owed codes and when each code last went out in JSON.
  const callers = new Map<string, { owed: Set<HintCode>; sentAt: Map<HintCode, number> }>();

  function stateOf(caller: string) {
    let state = callers.get(caller);
    if (!state) {
      state = { owed: new Set(), sentAt: new Map() };
      callers.set(caller, state);
      if (callers.size > MAX_CALLERS) callers.delete(callers.keys().next().value!);
    }
    return state;
  }

  function owe(caller: string, code: HintCode) {
    const state = stateOf(caller);
    if (now() - (state.sentAt.get(code) ?? -Infinity) >= RESEND_MS) state.owed.add(code);
  }

  function take(caller: string): Hint[] {
    const state = callers.get(caller);
    if (!state?.owed.size) return [];
    const hints = [...state.owed].map(code => ({ code, message: HINTS[code] }));
    for (const { code } of hints) state.sentAt.set(code, now());
    state.owed.clear();
    return hints;
  }

  return {
    async apply(response, request) {
      const caller = callerKey(request);
      if (!caller) return response;
      const trigger = triggerOf(request, response);
      if (trigger) {
        owe(caller, trigger);
        return withHeaders(response, { code: trigger, message: HINTS[trigger] });
      }
      if (!isJson(response) || !callers.get(caller)?.owed.size) return response;
      const body = await readObject(response);
      if (!body || "hints" in body) return response;
      const hints = take(caller);
      return replaceBody(response, { ...body, hints });
    },
  };
}

/** The slow call this reply answers, if any. */
function triggerOf(request: Request, response: Response): HintCode | undefined {
  const { pathname } = new URL(request.url);
  // `/adb` answers screencap with image/png; pull and bugreport answer octet-stream.
  if (request.method === "POST" && /^\/v1\/phones\/[^/]+\/adb\/?$/.test(pathname) && response.ok
    && (response.headers.get("content-type") ?? "").startsWith("image/png")) return "use_screenshot_route";
  return undefined;
}

/** A hash of the agent key, used only as an in-memory map key. Undefined for sessions, no auth or hints off. */
function callerKey(request: Request): string | undefined {
  if (request.headers.get("x-emuly-hints")?.trim().toLowerCase() === "off") return undefined;
  const auth = request.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S/i.test(auth)) return undefined;
  return createHash("sha256").update(auth).digest("base64url").slice(0, 16);
}

const isJson = (response: Response) => (response.headers.get("content-type") ?? "").includes("application/json") && !!response.body
  && Number(response.headers.get("content-length") ?? 0) <= BODY_LIMIT;

async function readObject(response: Response): Promise<Record<string, unknown> | undefined> {
  try {
    const text = await response.clone().text();
    if (text.length > BODY_LIMIT) return undefined;
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

function withHeaders(response: Response, hint: Hint): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Emuly-Hint", hint.code);
  headers.set("X-Emuly-Hint-Message", hint.message);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function replaceBody(response: Response, body: Record<string, unknown>): Response {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(body), { status: response.status, statusText: response.statusText, headers });
}
