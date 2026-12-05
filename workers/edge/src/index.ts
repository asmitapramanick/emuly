// The Emuly edge Worker. It serves the hot agent calls on the same /v1 URLs:
// POST /v1/phones/{id}/adb (JSON), GET /v1/phones/{id}/ui and GET /v1/phones/{id}/screenshot.
//
// Why: agents send these calls many times in a row. On Vercel each call holds a billed function open
// while the phone works, and it crosses one far region. Here the Worker runs near the caller, bills only
// CPU time, and talks to the phone directly. Agents see no change: same URLs, same headers, same bytes.
//
// How: it checks the agent key (isolate cache, then the KV mirror, then Turso with a read-only token), signs
// a one-use command ticket and sends the call to the runner's public port 8791. Every other request,
// and every call it is not sure about, goes to Emuly (ORIGIN) unchanged, which answers as it does today.
//
// Rules: it never logs keys, tickets or IPs; it never writes to Turso or KV; it reaches only
// <codespace>-8791.app.github.dev for a valid codespace name; it answers with the same bytes as Emuly
// because both build the reply with lib/edge/replies.ts and the same agent wrappers.
import { createHintBox, noteAdbArgs } from "../../../lib/agent-hints.ts";
import { withAgentHelp } from "../../../lib/agent-help.ts";
import { withSkillUpdate } from "../../../lib/skill-update.ts";
import { adbArguments, adbTimeout, isDownload, isScreencap } from "../../../phone/runner/adb-protocol.mjs";
import { PORTS, isCodespaceName, runnerHost } from "../../../phone/runner/contracts.mjs";
import { issueCommandTicket } from "../../../lib/edge/command-ticket.ts";
import { AGENT_KEY_PATTERN, EDGE_ACCESS_SQL, accessFromRow, agentKeyHash, edgeAccess, edgeAccessArgs, parseKeyRecord, parsePhoneRecord,
  type EdgeAccess } from "../../../lib/edge/access.ts";
import { adbErrorReply, adbRunnerBody, adbSuccessReply, edgeAnswerStands, NO_STORE, screenshotReply, uiReply } from "../../../lib/edge/replies.ts";

/** The parts of Cloudflare's KV binding this Worker uses. */
type Kv = { get(key: string, type: "json"): Promise<unknown> };
type Ctx = { waitUntil(task: Promise<unknown>): void };
export type Env = {
  /** Emuly itself, for example https://beta.emuly.xyz. Every call the Worker does not serve goes there. */
  ORIGIN: string;
  /** The base URL in agent help links, the same as Emuly's EMULY_BASE_URL. */
  BASE_URL: string;
  /** lib/agent-runbook.ts skillVersion() of this release, set at deploy (workers/edge/deploy.mjs). */
  SKILL_VERSION?: string;
  EMULY_DIRECT_SECRET?: string;
  /** https://<database>.turso.io */
  TURSO_URL?: string;
  TURSO_READ_TOKEN?: string;
  EDGE_KV?: Kv;
  /** A test deployment behind Vercel Deployment Protection: its automation bypass secret. Unset in production. */
  ORIGIN_BYPASS?: string;
  /** "off" sends every call to Emuly: a switch for a fast rollback without a deploy. */
  EDGE_MODE?: string;
};

const SKILL_NAME = "emuly-playbook";
const CACHE_MS = 30_000;
const IDEMPOTENCY_KEY = /^[\w.:-]{1,100}$/;
const ROUTE = /^\/v1\/phones\/([\w-]{1,100})\/(adb|ui|screenshot)\/?$/;
const CONNECTION_LOST = "The connection to the phone failed. The command may have run: check the phone, or retry with the same Idempotency-Key.";

// Per isolate, like a Vercel function instance: hints, and access for 30 s. Keys of the cache are hashes, never keys.
const hints = createHintBox();
const cache = new Map<string, { value: EdgeAccess | undefined; until: number }>();
/** Phones whose port 8791 did not answer as a runner: Emuly serves them for 30 s. */
const unreachable = new Map<string, number>();

function remember<T>(map: Map<string, T>, key: string, value: T) {
  if (map.size > 10_000) map.clear();
  map.set(key, value);
}

/** The same request, sent to Emuly. body: the bytes already read from it. */
function toOrigin(request: Request, env: Env, body?: string): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.delete("host");
  if (env.ORIGIN_BYPASS) headers.set("x-vercel-protection-bypass", env.ORIGIN_BYPASS);
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  return fetch(new URL(`${url.pathname}${url.search}`, env.ORIGIN), { method: request.method, headers, redirect: "manual",
    ...(hasBody ? { body: body ?? request.body, duplex: "half" } : {}) } as RequestInit);
}

async function tursoRow(env: Env, sql: string, args: string[]) {
  const response = await fetch(`${env.TURSO_URL}/v2/pipeline`, { method: "POST", signal: AbortSignal.timeout(5_000),
    headers: { authorization: `Bearer ${env.TURSO_READ_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql, args: args.map(value => ({ type: "text", value })) } }, { type: "close" }] }) });
  if (!response.ok) throw new Error(`Turso ${response.status}`);
  const data = await response.json() as { results?: { type: string; response?: { result?: { cols: { name: string }[]; rows: { value: unknown }[][] } } }[] };
  const result = data.results?.[0];
  if (result?.type !== "ok" || !result.response?.result) throw new Error("Turso error");
  const { cols, rows } = result.response.result;
  const row = rows[0];
  return row ? Object.fromEntries(cols.map((col, index) => [col.name, row[index]?.value])) : undefined;
}

/** Key and phone, from the isolate cache, then KV, then Turso. Undefined: Emuly serves the call. */
async function accessFor(env: Env, keyHash: string, phoneId: string, now: number): Promise<EdgeAccess | undefined> {
  const name = `${keyHash}:${phoneId}`;
  const cached = cache.get(name);
  if (cached && cached.until > now) return cached.value;
  let key, phone;
  if (env.EDGE_KV) {
    const [k, p] = await Promise.all([env.EDGE_KV.get(`k:${keyHash}`, "json"), env.EDGE_KV.get(`p:${phoneId}`, "json")]).catch(() => [null, null]);
    key = parseKeyRecord(k); phone = parsePhoneRecord(p);
  }
  if (!key || !phone) ({ key, phone } = accessFromRow(await tursoRow(env, EDGE_ACCESS_SQL, edgeAccessArgs(phoneId, keyHash, now))));
  const value = edgeAccess(key, phone, now);
  remember(cache, name, { value, until: now + CACHE_MS });
  return value;
}

/** The agent wrappers of lib/diagnostics/api-usage-route.ts, in the same order. */
async function wrap(request: Request, env: Env, finishHints: (response: Response) => Promise<Response>, response: Response) {
  let helped = response;
  try { helped = await withAgentHelp(response, request, env.BASE_URL); } catch { /* keep the reply */ }
  try { helped = await finishHints(helped); } catch { /* keep the reply */ }
  let final = helped;
  try { final = await withSkillUpdate(helped, request, env.SKILL_VERSION!, env.BASE_URL, SKILL_NAME); } catch { /* keep the reply */ }
  const headers = new Headers(final.headers);
  headers.set("x-emuly-edge", "1");
  return new Response(final.body, { status: final.status, statusText: final.statusText, headers });
}

type Call = { method: "GET" | "POST"; runnerPath: string; body: string; route: string; adb?: { args: string[]; binary: boolean; download: boolean; timeoutS: number; idem?: string } };

/** Reads and checks the call as Emuly would. Undefined: anything unusual, so Emuly answers it. */
async function readCall(request: Request, kind: string): Promise<{ call?: Call; body?: string }> {
  const url = new URL(request.url);
  if (kind === "ui") {
    if (request.method !== "GET") return {};
    const all = url.searchParams.get("all");
    if (all !== null && all !== "0" && all !== "1") return {};
    return { call: { method: "GET", runnerPath: all === "1" ? "/ui?all=1" : "/ui", body: "", route: "GET /ui" } };
  }
  if (kind === "screenshot") {
    if (request.method !== "GET") return {};
    const raw = url.searchParams.get("scale");
    const scale = raw === null || raw === "" ? undefined : Number(raw);
    if (scale !== undefined && (!Number.isFinite(scale) || scale < 0.1 || scale > 1)) return {};
    return { call: { method: "GET", runnerPath: scale === undefined ? "/screenshot" : `/screenshot?${new URLSearchParams({ scale: String(scale) })}`, body: "", route: "GET /screenshot" } };
  }
  if (request.method !== "POST" || !request.headers.get("content-type")?.startsWith("application/json")) return {};
  if (Number(request.headers.get("content-length") ?? 0) > 64 * 1024) return {};
  const body = await request.text();
  if (body.length > 64 * 1024) return { body };
  let args: string[], timeoutS: number;
  try {
    const value = JSON.parse(body) as { args?: unknown; timeout_s?: unknown };
    if (!value || typeof value !== "object" || Array.isArray(value)) return { body };
    args = adbArguments(value.args, 0);
    timeoutS = adbTimeout(value.timeout_s, args);
  } catch { return { body }; }
  const idem = request.headers.get("idempotency-key") ?? undefined;
  if (idem !== undefined && !IDEMPOTENCY_KEY.test(idem)) return { body };
  const download = isDownload(args);
  const binary = download || request.headers.get("accept")?.includes("image/png") === true || isScreencap(args);
  return { body, call: { method: "POST", runnerPath: "/adb", body: adbRunnerBody(args, timeoutS, binary), route: "POST /adb",
    adb: { args, binary, download, timeoutS, ...(idem ? { idem } : {}) } } };
}

/** Why a call went to Emuly: a stage name and an error class only, never a key, ID or body. */
function fallback(stage: string, error?: unknown) {
  console.log(`edge fallback: ${stage}${error instanceof Error ? ` (${error.name}: ${error.message.slice(0, 80)})` : ""}`);
}

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const url = new URL(request.url);
  const match = ROUTE.exec(url.pathname);
  const bearer = /^Bearer\s+(\S+)$/i.exec((request.headers.get("authorization") ?? "").trim())?.[1];
  // Only agent-key calls with no browser Origin. Cookies, Origins and all other routes stay with Emuly.
  if (!match || !bearer || !AGENT_KEY_PATTERN.test(bearer) || env.EDGE_MODE === "off" || !env.SKILL_VERSION || !env.EMULY_DIRECT_SECRET
    || !env.TURSO_URL || !env.TURSO_READ_TOKEN || request.headers.get("origin") || request.headers.get("sec-fetch-site") === "cross-site") {
    if (match && bearer) fallback(`gate key=${AGENT_KEY_PATTERN.test(bearer)} mode=${env.EDGE_MODE !== "off"} skill=${!!env.SKILL_VERSION} secret=${!!env.EMULY_DIRECT_SECRET} turso=${!!env.TURSO_URL && !!env.TURSO_READ_TOKEN} origin=${!!request.headers.get("origin")}`);
    return toOrigin(request, env);
  }
  const phoneId = match[1]!;
  if ((unreachable.get(phoneId) ?? 0) > now) return toOrigin(request, env);
  const { call, body } = await readCall(request, match[2]!);
  if (!call) return toOrigin(request, env, body);
  let access: EdgeAccess | undefined;
  try { access = await accessFor(env, agentKeyHash(bearer), phoneId, now); } catch (error) { fallback("access", error); access = undefined; }
  if (!access || !isCodespaceName(access.codespace)) { fallback("no_access"); return toOrigin(request, env, body); }
  const issued = issueCommandTicket({ codespaceName: access.codespace, phoneId, userId: access.userId, keyId: access.keyId,
    method: call.method, path: call.runnerPath, body: call.body, note: request.headers.get("x-emuly-note"), idem: call.adb?.idem },
    { secret: env.EMULY_DIRECT_SECRET, now });
  if (!issued) return toOrigin(request, env, body);

  // The agent wrappers read this copy; the original body is already read.
  const agentRequest = new Request(request.url, { method: request.method, headers: request.headers, ...(body !== undefined ? { body } : {}) });
  if (call.adb) noteAdbArgs(agentRequest, call.adb.args);
  let finishHints = async (response: Response) => response;
  try { finishHints = hints.begin(agentRequest); } catch { /* no hints */ }

  let runner: Response;
  try {
    runner = await fetch(`https://${runnerHost(access.codespace, PORTS.DIRECT)}${call.runnerPath}`, { method: call.method, redirect: "manual",
      headers: { authorization: `Emuly-Command ${issued.ticket}`, ...(call.method === "POST" ? { "content-type": "application/json" } : {}) },
      ...(call.method === "POST" ? { body: call.body } : {}),
      signal: AbortSignal.timeout(call.adb ? call.adb.timeoutS * 1000 + 20_000 : 25_000) });
  } catch (error) {
    fallback("runner_fetch", error);
    // A read is safe to send again. An adb command may have reached the phone: say so, as Emuly does.
    if (!call.adb) return toOrigin(request, env, body);
    return wrap(agentRequest, env, finishHints, Response.json({ error: "request_failed", message: CONNECTION_LOST, ran: "unknown" },
      { status: 502, headers: { "Cache-Control": NO_STORE } }));
  }
  if (runner.headers.get("x-emuly-edge") !== "runner") {
    // Not the runner: a stopped codespace, a private port, or an old runner. Nothing ran.
    await runner.body?.cancel();
    fallback(`runner_${runner.status}`);
    if (runner.headers.get("x-emuly-edge") !== "refused") remember(unreachable, phoneId, now + CACHE_MS);
    return toOrigin(request, env, body);
  }
  if (!runner.ok) {
    let value: Record<string, unknown> = {};
    try { const parsed: unknown = await runner.json(); if (parsed && typeof parsed === "object") value = parsed as Record<string, unknown>; } catch {}
    if (!edgeAnswerStands(call.route, runner.status, value.ran)) return toOrigin(request, env, body);
    return wrap(agentRequest, env, finishHints, adbErrorReply(phoneId, runner.status, value, call.adb?.idem !== undefined));
  }
  if (call.adb) return wrap(agentRequest, env, finishHints, (await adbSuccessReply(runner, call.adb)).reply);
  if (call.route === "GET /ui") {
    let value: unknown;
    try { value = await runner.json(); } catch { return toOrigin(request, env, body); }
    return wrap(agentRequest, env, finishHints, uiReply(value));
  }
  if (!runner.headers.get("content-type")?.startsWith("image/png")) { await runner.body?.cancel(); return toOrigin(request, env, body); }
  return wrap(agentRequest, env, finishHints, screenshotReply(await runner.arrayBuffer(), runner.headers.get("x-screenshot-scale")));
}

export default {
  async fetch(request: Request, env: Env, _ctx: Ctx): Promise<Response> {
    try { return await handle(request, env); }
    catch { return toOrigin(request, env); }
  },
};
