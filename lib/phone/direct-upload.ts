import "server-only";
import { PORTS, runnerHost } from "../../phone/runner/contracts.mjs";
import { waitForDirectPort } from "./direct-stream.ts";
import { issueUploadTicket, type UploadFile } from "./direct-ticket.ts";
import { findPhone } from "./phones.ts";

// An upload is not interactive like the first video frame (PUBLIC_WAIT_MS in direct-stream.ts), and the
// Vercel path refuses bodies over 4.5 MB, so it is worth waiting longer for the port.
const UPLOAD_PORT_WAIT_MS = 15_000;

/**
 * A ticket for `PUT https://<codespace>-8791.app.github.dev/adb`. Large files go straight to the phone,
 * because Vercel refuses function bodies over 4.5 MB. Undefined when EMULY_DIRECT_SECRET is not set
 * or the port could not be made public.
 */
export async function directUploadTicket(userId: number, phoneId: string, input: { args: string[]; timeout_s: number; files: UploadFile[] },
  { find = findPhone, secret = process.env.EMULY_DIRECT_SECRET } = {}) {
  if (!secret) return undefined;
  const phone = await find(userId, phoneId);
  if (!phone?.codespace_name) return undefined;
  if (!await waitForDirectPort(userId, phone.codespace_name, phone.android_started_at, UPLOAD_PORT_WAIT_MS)) return undefined;
  const issued = issueUploadTicket({ codespaceName: phone.codespace_name, phoneId, userId, ...input }, { secret });
  return issued ? { url: `https://${runnerHost(phone.codespace_name, PORTS.DIRECT)}/adb`, ...issued } : undefined;
}
