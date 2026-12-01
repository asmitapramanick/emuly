import "server-only";
import { PORTS, runnerHost } from "../../phone/runner/contracts.mjs";
import { getAccessToken } from "../github/github-token.ts";
import { makeDirectPortPublic, reopenDirectPort } from "../github/codespace-tunnel.ts";
import { issueChunkTicket, issueDirectTicket } from "./direct-ticket.ts";

/** EMULY_DIRECT_STREAM: "off" (default), "all", or a comma list of user ids. */
export function directStreamEnabled(userId: number, flag = process.env.EMULY_DIRECT_STREAM ?? "off") {
  if (!process.env.EMULY_DIRECT_SECRET) return false;
  if (flag === "all") return true;
  return flag.split(",").map(item => item.trim()).includes(String(userId));
}

export const PUBLIC_WAIT_MS = 2_500;

// Why this cache exists, and why it is keyed by boot:
// Port 8791 must be public for the direct path. Making it public costs about 1.5 s of GitHub and
// tunnel calls, so we do it once and remember the result. But GitHub removes the port's public
// setting each time the codespace stops. A cache keyed only by codespace then said "public" for a
// closed port after the first Stop and Wake: every viewer failed fast on the direct path, the browser
// blamed the user's network ("blocked", with DNS advice), and video stayed on the slower Vercel path.
// So each entry also keeps the boot (phones.android_started_at). A new boot is a cache miss, and the
// first ticket after a start makes the port public again. That call happens anyway on a cold server,
// so normal use gets no extra trip. A caller with no boot (the app-install route) uses the entry as it is.
//
// Option we did not take (1 Dec 2026): declare port 8791 as public in the codespace config
// (devcontainer.json "portsAttributes"), so GitHub opens it at each start and the first ticket after
// a Wake skips the ~1.3 s publish call. Not done because: (1) it is not confirmed that GitHub accepts a
// public visibility from that file; (2) GitHub reads the file only when it creates a codespace, so
// existing phones would not get it; (3) an org policy that forbids public ports would ignore it.
// It could only be a speed gain on top of this cache, never a replacement: keep this code as the safety net.
type PortEntry = { boot: string | undefined; pending: Promise<boolean> };
const g = globalThis as unknown as { __directPorts?: Map<string, PortEntry> };
const ports = () => g.__directPorts ??= new Map();

type PortOptions = { boot?: string | null; publish?: typeof makeDirectPortPublic; token?: typeof getAccessToken };

/** One public-port call per codespace boot per server instance. A failure is forgotten, so a later ticket tries again. */
export function ensureDirectPort(userId: number, codespaceName: string, { boot, publish = makeDirectPortPublic, token = getAccessToken }: PortOptions = {}) {
  const known = ports().get(codespaceName);
  if (known && (!boot || known.boot === boot)) return known.pending;
  const entry: PortEntry = { boot: boot ?? known?.boot, pending: token(userId).then(secret => publish(secret, codespaceName, AbortSignal.timeout(15_000))).catch(() => false) };
  void entry.pending.then(ok => { if (!ok && ports().get(codespaceName) === entry) ports().delete(codespaceName); });
  ports().set(codespaceName, entry);
  return entry.pending;
}

/**
 * The browser said the direct path failed fast ("blocked"). That has two causes, and the browser
 * cannot tell them apart: the user's network refuses *.app.github.dev (DNS block), or our port is
 * not public (for example, a codespace restart that this server instance did not see).
 * We ask GitHub. "reopened": the port was closed and is public again, so it was our fault and the
 * caller must not save a network block. "public": the port was open, so the block is real and must
 * stay visible. "unknown": GitHub did not answer; the caller keeps the old behavior (save the block),
 * so a real block is never hidden by a GitHub error.
 * This runs only after a fast failure, at most once per tab, while video already plays through Vercel.
 */
export async function recheckDirectPort(userId: number, codespaceName: string, { boot, reopen = reopenDirectPort, token = getAccessToken }:
  { boot?: string | null; reopen?: typeof reopenDirectPort; token?: typeof getAccessToken } = {}): Promise<"reopened" | "public" | "unknown"> {
  const state = await token(userId).then(secret => reopen(secret, codespaceName, AbortSignal.timeout(15_000))).catch(() => "unknown" as const);
  if (state === "reopened" || state === "public") ports().set(codespaceName, { boot: boot ?? undefined, pending: Promise.resolve(true) });
  return state === "reopened" || state === "public" ? state : "unknown";
}

/**
 * Makes port 8791 public and wakes GitHub's tunnel for it while Android boots, before any viewer asks.
 *
 * Why (measured 1 Dec 2026 on Bright Fox, Stop then Wake): our runner listened on 8791 from 21:51:15 IST,
 * 42 s before the first viewer. The first ticket made the port public at about 21:51:57. For the next
 * ~4.5 s GitHub's tunnel held every request to the port (a curl took 4.46 s; DNS, TCP and TLS took 0.11 s,
 * and the request never reached the runner). The browser gives the direct socket 3 s (DIRECT_OPEN_MS), so
 * the first try after each Wake failed and the video started on the slower Vercel path. Later requests
 * took 0.2-0.3 s. A warm codespace does not have this stall: it comes only with the first publish after a boot.
 *
 * So the boot (performBoot) calls this at its start. The publish is the same call the first ticket made,
 * only ~40 s earlier, and the request below takes the tunnel stall while Android still boots. The viewer
 * then finds a public, warm port. We keep DIRECT_OPEN_MS at 3 s, so a real network block still shows fast.
 * The request carries no ticket: the runner answers 404 and starts nothing. Never put a secret in it.
 * Errors are ignored: the first ticket still makes the port public, as before.
 */
export async function warmDirectPort(userId: number, codespaceName: string, boot: string,
  { ensure = ensureDirectPort, request = fetch }: { ensure?: typeof ensureDirectPort; request?: typeof fetch } = {}) {
  if (!directStreamEnabled(userId)) return false;
  if (!await ensure(userId, codespaceName, { boot })) return false;
  await request(`https://${runnerHost(codespaceName, PORTS.DIRECT)}/warm`, { method: "HEAD", signal: AbortSignal.timeout(15_000) })
    .then(response => response.body?.cancel(), () => {});
  return true;
}

export type DirectStream = { url: string; ticket: string };

/** The direct URL and ticket, or undefined when the browser must use the Vercel path. */
export async function directStream(input: { userId: number; phoneId: string; codespaceName: string; sessionId: string; quality: string; origin: string; boot?: string | null }): Promise<DirectStream | undefined> {
  if (!directStreamEnabled(input.userId)) return undefined;
  // The first ticket waits a short time. If the port is not public yet, this view uses Vercel.
  const ready = await Promise.race([ensureDirectPort(input.userId, input.codespaceName, { boot: input.boot }),
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), PUBLIC_WAIT_MS))]);
  if (!ready) return undefined;
  const ticket = issueDirectTicket({ ...input });
  return ticket ? { url: `wss://${runnerHost(input.codespaceName, PORTS.DIRECT)}`, ticket } : undefined;
}

export type DirectChunks = { url: string; ticket: string; exp: number };

/**
 * The direct URL and chunk ticket for one browser APK upload, or undefined when the chunks must use Vercel.
 * The caller checks that the runner reports the `directChunk` capability.
 */
export async function directChunks(input: { userId: number; phoneId: string; codespaceName: string; operationId: string; origin: string; boot?: string | null }): Promise<DirectChunks | undefined> {
  if (!directStreamEnabled(input.userId)) return undefined;
  const ready = await Promise.race([ensureDirectPort(input.userId, input.codespaceName, { boot: input.boot }),
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), PUBLIC_WAIT_MS))]);
  if (!ready) return undefined;
  const issued = issueChunkTicket(input);
  return issued ? { url: `https://${runnerHost(input.codespaceName, PORTS.DIRECT)}`, ...issued } : undefined;
}
