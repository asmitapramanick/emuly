import { createHash, randomBytes } from "node:crypto";
import { COMMAND_TICKET_TTL_MS, signCommandTicket } from "../../phone/runner/direct-ticket.mjs";
import { directPhoneKey } from "./phone-key.ts";

export type CommandTicketInput = {
  codespaceName: string; phoneId: string; userId: number; keyId: number;
  method: "GET" | "POST"; path: string; body: string;
  /** The raw X-Emuly-Note header. Emuly cleans it before it writes an activity row. */
  note?: string | null;
  /** A valid Idempotency-Key. The runner takes it from the ticket, never from the request. */
  idem?: string;
};

/**
 * A one-use ticket for one agent call on `https://<codespace>-8791.app.github.dev<path>`, valid for 30 s.
 * It locks the method, the path with its query and the SHA-256 of the body (phone/runner/direct-ticket.mjs).
 */
export function issueCommandTicket(input: CommandTicketInput, { secret, now = Date.now() }: { secret: string | undefined; now?: number }) {
  const key = directPhoneKey(input.codespaceName, secret);
  if (!key) return undefined;
  const exp = now + COMMAND_TICKET_TTL_MS;
  const ticket = signCommandTicket(key, { codespace: input.codespaceName, phoneId: input.phoneId, userId: input.userId,
    keyId: input.keyId, method: input.method, path: input.path,
    bodySha256: createHash("sha256").update(input.body, "utf8").digest("hex"),
    ...(input.note ? { note: input.note.slice(0, 200) } : {}), ...(input.idem ? { idem: input.idem } : {}),
    nonce: randomBytes(18).toString("base64url"), exp }) as string;
  return { ticket, exp };
}
