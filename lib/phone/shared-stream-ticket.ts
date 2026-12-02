import { randomBytes, createHash } from "node:crypto";
import type { DatabaseQueries } from "../data/async-database.ts";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * The one-time ticket for the Vercel video relay (/app/phones/[id]/stream). It lives in Turso, so
 * takeSharedStreamTicket can use it up with DELETE ... RETURNING: a copied ticket never works twice.
 *
 * Do not replace it with a signed (HMAC) ticket to save the two Turso writes (idea from 3 Dec 2026).
 * A signature proves who made a ticket, not that nobody used it yet. Stopping a second use needs a
 * shared record of used tickets, and Vercel Fluid instances share no memory, so a per-instance list
 * lets a copied ticket open the relay again on another instance until it expires. The direct port
 * can use signed tickets because one runner process checks them all and keeps the used nonces
 * (phone/runner/direct-ticket.mjs). The safe way to save writes is the one in use: the page asks with
 * relay=0 while it tries the direct port, and gets this ticket only for a fallback (phone-stream-api.ts).
 */
export async function issueSharedStreamTicket(database: DatabaseQueries, ticket: {
  userId: number; phoneId: string; sessionId: string; origin: string; cookie: string;
}) {
  await database.execute("DELETE FROM stream_tickets WHERE expires_at <= unixepoch()");
  const value = randomBytes(32).toString("base64url");
  await database.execute({ sql: `INSERT INTO stream_tickets (hash, user_id, phone_id, session_id, origin, cookie_hash, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, unixepoch() + 60)`, args: [hash(value), ticket.userId, ticket.phoneId, ticket.sessionId, ticket.origin, hash(ticket.cookie)] });
  return value;
}
export async function takeSharedStreamTicket(database: DatabaseQueries, value: string, phoneId: string, origin: string, cookie: string) {
  if (!/^[\w-]{43}$/.test(value)) return;
  const row = (await database.execute({ sql: `DELETE FROM stream_tickets WHERE hash = ? AND phone_id = ? AND origin = ?
    AND cookie_hash = ? AND expires_at > unixepoch() RETURNING user_id, session_id`,
    args: [hash(value), phoneId, origin, hash(cookie)] })).rows[0];
  return row ? { userId: Number(row.user_id), sessionId: String(row.session_id) } : undefined;
}
