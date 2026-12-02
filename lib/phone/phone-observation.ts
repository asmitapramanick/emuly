import type { Client } from "@libsql/client";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env.ts";
import { createDiagnostics, newDiagnosticId } from "../diagnostics/diagnostics.ts";
import { diagnosticId, type Step, type StepCode } from "../diagnostics/diagnostic-contract.ts";

type Owner = { userId: number; id: string };
type Window = { operationId?: string; expires: number; inputUntil: number; lastInputSummary: number };
type BrowserAttempt = { operationId: string; expires: number; runId: string; sequence: number; reports: number;
  lastPresence: number; milestones: Set<string> };
const ATTEMPT_MS = 30 * 60000;
const ATTEMPT_LABEL = "emuly-browser-attempt-v1";
const windows = new WeakMap<Client, ReturnType<typeof createPhoneObservations>>();

/** A browser sends presence every 5 minutes, so each presence step carries a lease of 5.5 minutes.
 * Presence never affects keep-awake policy. */
export const PRESENCE_LEASE_MS = 330_000;
export function phoneObservations(database: Client) {
  let value = windows.get(database);
  if (!value) { value = createPhoneObservations(database); windows.set(database, value); }
  return value;
}
export function createPhoneObservations(database: Client) {
  const store = createDiagnostics(database);
  const viewing = new Map<string, Window>();
  const attempts = new Map<string, BrowserAttempt>();
  const opening = new Map<string, Promise<Window>>();
  // Diagnostics cover every phone when EMULY_DIAGNOSTICS=1. There is no per-phone filter.
  const enabled = (_phone: Owner) => process.env.EMULY_DIAGNOSTICS === "1";
  function window(phone: Owner): Promise<Window> {
    const key = `${phone.userId}:${phone.id}`;
    const existing = opening.get(key);
    if (existing) return existing;
    const task = loadWindow(phone).finally(() => opening.delete(key));
    opening.set(key, task);
    return task;
  }
  async function loadWindow(phone: Owner): Promise<Window> {
    const key = `${phone.userId}:${phone.id}`, now = Date.now();
    for (const [id, w] of viewing) if (w.expires < now) { await store.finish(w.operationId, "succeeded"); viewing.delete(id); }
    let w = viewing.get(key);
    if (w && !await store.active(w.operationId)) { viewing.delete(key); w = undefined; }
    if (!w) {
      w = { operationId: await store.operation(phone.userId, phone.id, "viewing_session", true), expires: now + 15 * 60000,
        inputUntil: 0, lastInputSummary: 0 };
      viewing.set(key, w);
    }
    return w;
  }
  async function mark(phone: Owner, code: StepCode, extra: Partial<Step> = {}) {
    if (!enabled(phone)) return;
    const w = await window(phone);
    await store.mark(w.operationId, code, { recentInput: w.inputUntil > Date.now(), ...extra });
  }
  /** The attempt a signed id names, or undefined. Counters are per instance; each instance writes with its own run id. */
  function attempt(phone: Owner, value: unknown): BrowserAttempt | undefined {
    if (typeof value !== "string" || value.length > 128) return;
    const [nonce, operationId, expiresText, mac, extra] = value.split(".");
    if (extra !== undefined || !diagnosticId(nonce) || !diagnosticId(operationId) || !expiresText || !mac) return;
    const head = `${nonce}.${operationId}.${expiresText}`, expected = Buffer.from(attemptMac(phone, head)), given = Buffer.from(mac);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return;
    const expires = parseInt(expiresText, 36), now = Date.now();
    if (!(expires > now)) return;
    for (const [id, a] of attempts) if (a.expires < now) attempts.delete(id);
    let a = attempts.get(nonce);
    if (!a) {
      if (attempts.size >= 1000) return;
      a = { operationId, expires, runId: newDiagnosticId(), sequence: 0, reports: 0, lastPresence: 0, milestones: new Set() };
      attempts.set(nonce, a);
    }
    return a;
  }
  return {
    mark,
    async scope<T>(phone: Owner, work: () => Promise<T>): Promise<T> { return enabled(phone) ? store.scope((await window(phone)).operationId, work) : work(); },
    async input(phone: Owner) {
      if (!enabled(phone)) return;
      const w = await window(phone);
      w.inputUntil = Date.now() + 60000;
      if (Date.now() - w.lastInputSummary >= 60000) {
        w.lastInputSummary = Date.now();
        await store.mark(w.operationId, "input_summary", { recentInput: true });
      }
    },
    /**
     * The attempt id is a signed token: <nonce>.<operationId>.<expires>.<mac>. The mac binds the owner and
     * the phone, so any server instance can check it. Before, the attempt lived in the memory of the instance
     * that issued it, and a report that reached another Vercel instance got 400.
     */
    async issue(phone: Owner) {
      if (!enabled(phone)) return;
      const operationId = (await window(phone)).operationId;
      if (!operationId) return;
      const head = `${newDiagnosticId()}.${operationId}.${(Date.now() + ATTEMPT_MS).toString(36)}`;
      return `${head}.${attemptMac(phone, head)}`;
    },
    async ingest(phone: Owner, value: unknown): Promise<boolean> {
      if (!enabled(phone) || !value || typeof value !== "object" || Array.isArray(value)) return false;
      const r = value as Record<string, unknown>;
      if (Object.keys(r).some(k => !["attemptId", "code", "durationMs", "visible", "reason", "ageMs"].includes(k))) return false;
      // A batched report says how long ago it happened, so the step keeps its real time.
      if (r.ageMs !== undefined && (!Number.isSafeInteger(r.ageMs) || Number(r.ageMs) < 0 || Number(r.ageMs) > 600000)) return false;
      const at = Date.now() - Number(r.ageMs ?? 0);
      const a = attempt(phone, r.attemptId);
      if (!a || a.reports >= 180) return false;
      if (!await store.sameRun(a.operationId)) return false;
      if (!["first_decoded", "first_painted", "presence", "reconnect", "screenshot_fallback", "direct_path"].includes(String(r.code))) return false;
      if (!Number.isSafeInteger(r.durationMs) || Number(r.durationMs) < 0 || Number(r.durationMs) > 1800000
        || typeof r.visible !== "boolean" || !["none", "socket_closed", "decoder_failed", "queue_full", "hidden", "stale", "phone_stopped", "timeout", "connection_failed"].includes(String(r.reason))) return false;
      // The two direct reasons belong only to direct_path, and direct_path takes no other failure reason.
      const directReason = r.reason === "timeout" || r.reason === "connection_failed";
      if (directReason !== (r.code === "direct_path" && r.reason !== "none")) return false;
      if (["first_decoded", "first_painted", "screenshot_fallback", "direct_path"].includes(String(r.code))) {
        if (a.milestones.has(String(r.code))) return true;
        a.milestones.add(String(r.code));
      } else if (Math.abs(at - a.lastPresence) < 10000) return false;
      else a.lastPresence = at;
      a.reports++;
      const ts = new Date(at).toISOString();
      return store.write(a.operationId, { stepId: newDiagnosticId(), producer: "browser", producerRunId: a.runId, sequence: ++a.sequence,
        attempt: 1, startedAt: ts, finishedAt: ts, durationMs: r.durationMs, code: r.code, visible: r.visible,
        outcome: r.code === "direct_path" && r.reason !== "none" ? "failed" : "succeeded", errorCode: r.reason, quality: "observed_interval", ...(r.code === "presence" ? { presenceLeaseMs: PRESENCE_LEASE_MS } : {}) });
    },
  };
}

function attemptMac(phone: Owner, head: string) {
  return createHmac("sha256", env.tokenKey).update(`${ATTEMPT_LABEL}
${phone.userId}
${phone.id}
${head}`).digest("base64url").slice(0, 32);
}
