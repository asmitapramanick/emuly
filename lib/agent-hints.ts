import { createHash } from "node:crypto";

/**
 * Hints on success: advice when an agent works the slow way (docs/agent-experience-plan.md, Phase 2).
 *
 * A hint never changes the status, the body's own fields or the error code. It only adds:
 * - On a JSON reply to the slow call itself: a `hints` list, at once. The hint is about that call,
 *   so it is sent next to it (an `input tap X Y` through /adb).
 * - On a binary reply (a PNG): `X-Emuly-Hint` and `X-Emuly-Hint-Message` headers, at once.
 *   Agents save PNGs with `-o` and rarely read headers, so the hint is also owed and sent with
 *   the caller's next JSON object reply.
 *
 * Rules:
 * - Only agent keys get hints. The browser (session cookie) gets none.
 * - `X-Emuly-Hints: off` turns them off (some tools pay per token).
 * - The same hint goes into JSON at most once per caller per 10 minutes.
 *
 * Owed hints live in memory, in this function instance. That adds no network trip. When the next
 * call lands on another instance the hint is missed, which costs nothing; the next slow call owes it again.
 *
 * To add a hint: add its message to HINTS and its rule to RULES.
 *
 * Use: `const finish = hints.begin(request)` before the route runs (it may read a small JSON body
 * from a copy of the request), then `response = await finish(response)`.
 */

export const HINTS = {
  use_screenshot_route: "Screenshots: GET /v1/phones/<id>/screenshot?scale=0.5 - same screen, ~1/4 of the image tokens, "
    + "shared within 1 s. Drop scale for a full-size picture for the user.",
  tap_by_element: "Taps at guessed points miss when the layout moves. agent-device clicks real buttons by text and waits for them. "
    + "Setup: emuly-playbook references/tasks/agent-device.md (ask the user first). "
    + "Without it: GET /v1/phones/<id>/ui gives each element's tap point.",
  use_apps_open: "Opening apps: POST /v1/phones/<id>/apps/open {\"packageId\":\"com.app\"} finds the launcher activity for you; "
    + "add \"restart\":true to force-stop first or \"clear_data\":true to reset the app. The reply names the app in front. "
    + "GET /v1/phones/<id>/apps lists the packages.",
  use_app_installs: "For an APK, POST /v1/phones/<id>/app-installs takes the file or a URL and reports progress. "
    + "A URL skips the upload. emuly-playbook references/tasks/apps.md.",
  use_pull: "Reading files: POST /v1/phones/<id>/adb {\"args\":[\"pull\",\"/path/on/phone\"]} returns the file itself (up to 100 MB), "
    + "with no base64 and no 5 MB text limit. Save it with curl -o.",
  use_links: "To reach a server on your machine from the phone, use POST /v1/phones/<id>/links. "
    + "GET /v1/phones/<id>/net-check tests the route. emuly-playbook references/tasks/local-servers.md.",
} as const;
export type HintCode = keyof typeof HINTS;
export type Hint = { code: HintCode; message: string };

const RESEND_MS = 10 * 60_000;
const MAX_CALLERS = 5_000;
const BODY_LIMIT = 64 * 1024;

/**
 * `begin` runs before the route and returns `finish`, which adds hint headers or a `hints` field
 * to the reply. `finish` returns the same response when there is nothing to add.
 */
export type HintBox = { begin(request: Request): (response: Response) => Promise<Response> };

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

  async function finish(caller: string, request: Request, response: Response, sent?: AdbBody): Promise<Response> {
    const trigger = triggerOf(request, response, sent);
    if (trigger && !isJson(response)) {
      owe(caller, trigger);
      return withHeaders(response, { code: trigger, message: HINTS[trigger] });
    }
    if (trigger) owe(caller, trigger);
    if (!isJson(response) || !callers.get(caller)?.owed.size) return response;
    const body = await readObject(response);
    if (!body || "hints" in body) return response;
    return replaceBody(response, { ...body, hints: take(caller) });
  }

  return {
    begin(request) {
      const caller = callerKey(request);
      if (!caller) return async response => response;
      const sent = readAdbBody(request);
      return async response => finish(caller, request, response, await sent);
    },
  };
}

type AdbBody = { args?: unknown };

const isAdb = (request: Request) => request.method === "POST" && /^\/v1\/phones\/[^/]+\/adb\/?$/.test(new URL(request.url).pathname);

/** What a hint rule sees: the /adb args, the shell commands in them, and the reply. */
type Call = { args: unknown[]; commands: string[]; response: Response };

/**
 * One row per hint, checked in order; the first match wins. `onErrors` rules also fire on a failed
 * reply, because a failed call is when the agent reads the reply most closely.
 */
const RULES: { code: HintCode; onErrors: boolean; match(call: Call): boolean }[] = [
  { code: "use_apps_open", onErrors: true, match: ({ commands }) => commands.some(c => /^(?:am\s+start(?:-activity)?\b|monkey\s+.*-p\s)/.test(c)) },
  // `adb install`, not `shell pm install`, which reads a file already on the phone.
  { code: "use_app_installs", onErrors: true, match: ({ args }) => args[0] === "install" || args[0] === "install-multiple" },
  { code: "use_links", onErrors: true, match: ({ commands }) => commands.some(c => /^(?:(?:toybox\s+)?(?:nc|netcat)\s|cmd\s+connectivity\b)/.test(c)) },
  // base64 is always a binary read. cat only when the output was over 5 MB or not text (the runner says so).
  { code: "use_pull", onErrors: true, match: ({ commands, response }) => commands.some(c => /^base64\s+\S/.test(c))
    || (commands.some(c => /^cat\s+\S/.test(c)) && (response.status === 413 || response.headers.get("x-emuly-output") === "binary")) },
  // `/adb` answers screencap with image/png; pull and bugreport answer octet-stream.
  { code: "use_screenshot_route", onErrors: false, match: ({ response }) => (response.headers.get("content-type") ?? "").startsWith("image/png") },
  { code: "tap_by_element", onErrors: false, match: ({ commands }) => commands.some(c => /^input\s+(?:touchscreen\s+)?tap\s+\d/.test(c)) },
];

/** The slow call this reply answers, if any. */
function triggerOf(request: Request, response: Response, sent?: AdbBody): HintCode | undefined {
  if (!isAdb(request)) return undefined;
  const args = Array.isArray(sent?.args) ? sent.args : [];
  const call = { args, commands: shellCommands(args), response };
  return RULES.find(rule => (rule.onErrors || response.ok) && rule.match(call))?.code;
}

/**
 * The commands in a `shell` call, split at `;`, `&&`, `||` and `|`, so `sleep 1; am start ...` counts.
 * Works for one shell string and for separate args. Empty for anything else.
 */
export function shellCommands(args: unknown[]): string[] {
  if (args[0] !== "shell" || !args.every(arg => typeof arg === "string")) return [];
  return (args.slice(1) as string[]).join(" ").split(/;|&&|\|\||\|/).map(part => part.trim()).filter(Boolean);
}

/** The JSON body of an /adb call, read from a copy before the route reads it. Multipart uploads are skipped. */
async function readAdbBody(request: Request): Promise<AdbBody | undefined> {
  if (!isAdb(request) || !(request.headers.get("content-type") ?? "").includes("application/json")) return undefined;
  if (Number(request.headers.get("content-length") ?? 0) > BODY_LIMIT) return undefined;
  try {
    const text = await request.clone().text();
    return text.length > BODY_LIMIT ? undefined : JSON.parse(text) as AdbBody;
  } catch { return undefined; }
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
