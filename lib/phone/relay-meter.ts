import { waitUntil } from "@vercel/functions";
import type { Step } from "../diagnostics/diagnostic-contract.ts";
import { asyncDb } from "../data/async-db.ts";
import { phoneObservations } from "./phone-observation.ts";

/** The relay routes: H.264 video over /stream, PNG frames over /frames. */
export type RelayCode = "relay_video" | "relay_frames";
export type RelayMeter = { add(bytes: number): void; end(): void };

/**
 * Counts the bytes that one relay session moves through a Vercel function, in both directions.
 * Each byte here is Fast Origin Transfer, so this is the number to look at when that bill grows.
 *
 * Speed: add() only changes two numbers in memory. end() writes one diagnostic step after the
 * socket closed, through waitUntil, so the viewer never waits for Turso. end() runs once.
 */
export function relayMeter(phone: { userId: number; id: string }, code: RelayCode, now = Date.now): RelayMeter {
  const started = now();
  let bytes = 0, messages = 0, ended = false;
  return {
    add(size) { bytes += size; messages++; },
    end() {
      if (ended) return;
      ended = true;
      const write = phoneObservations(asyncDb()).mark(phone, code, relayStep(started, now(), bytes, messages)).catch(() => {});
      if (process.env.VERCEL) waitUntil(write);
    },
  };
}

/** The step fields for one ended session. Values are clamped to the bounds in diagnostic-contract.ts. */
export function relayStep(startedMs: number, endedMs: number, bytes: number, messages: number): Partial<Step> {
  const durationMs = Math.min(86_400_000, Math.max(0, Math.round(endedMs - startedMs)));
  return { startedAt: new Date(startedMs).toISOString(), finishedAt: new Date(startedMs + durationMs).toISOString(), durationMs,
    bytes: Math.min(1e12, Math.max(0, Math.round(bytes))), count: Math.min(100_000, messages) };
}

/** The byte length of a ws message, which can be one buffer or a list of parts. */
export function messageSize(data: ArrayBuffer | Buffer | Buffer[] | ArrayBufferView): number {
  return Array.isArray(data) ? data.reduce((n, part) => n + part.byteLength, 0) : data.byteLength;
}
