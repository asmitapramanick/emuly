// Agent replies that Vercel (lib/phone/phone-agent-api.ts) and the edge Worker (workers/edge) both build
// from a runner response, so an agent gets the same bytes from either one.
import { adbResult } from "../../phone/runner/adb-protocol.mjs";
import { checkScreenFirst } from "../agent-help.ts";
import { runnerUpdateMessage } from "../phone/phone-response.ts";

export const NO_STORE = "private, no-store";
const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { "Cache-Control": NO_STORE, ...headers } });

/** The body that Emuly sends to the runner's POST /adb for a JSON call with no files (lib/phone/phone-link.ts). */
export const adbRunnerBody = (args: string[], timeout_s: number, binary: boolean) => JSON.stringify({ args, timeout_s, binary });

/** A runner reply that is not 2xx, as the agent sees it. value is the runner's JSON body, or {}. */
export function adbErrorReply(id: string, status: number, value: Record<string, unknown>, keyed: boolean): Response {
  if (status === 404 || status === 405) {
    return json({ error: "runner_update_required", message: runnerUpdateMessage(id, "adb"), ran: false }, 503);
  }
  // ran: false = adb did not start, a retry is safe. true = it ran. "unknown" = it may have run:
  // check the phone before a retry, or retry with the same Idempotency-Key.
  // No `ran` means an old runner or a lost reply: the key may not be kept, so check the screen first.
  const runnerSaid = value.ran === true || value.ran === false || value.ran === "unknown";
  const ran = runnerSaid ? value.ran : "unknown";
  const message = typeof value.error === "string" ? value.error
    : `The phone's reply was lost (HTTP ${status}). The command may have run.`;
  const shown = [400, 409, 413, 415, 503, 504].includes(status) ? status : 502;
  const error = shown === 409 ? "phone_conflict" : shown === 413 ? "output_too_large" : shown === 415 ? "invalid_input"
    : shown === 503 ? "adb_unavailable" : shown === 504 ? "adb_timeout" : "adb_failed";
  return json({ error, message, ran, ...(value.replayed === true ? { replayed: true } : {}),
    ...(runnerSaid ? {} : checkScreenFirst(id, keyed)) }, shown === 415 ? 400 : shown);
}

/**
 * A 2xx runner reply, as the agent sees it, with the exit code for the activity row (-1: invalid).
 * binary: a PNG or a pulled file. download: a pulled file, streamed through.
 */
export async function adbSuccessReply(response: Response, { binary, download }: { binary: boolean; download: boolean }): Promise<{ reply: Response; exitCode: number }> {
  if (binary && download && response.body) {
    // Stream the file through. Buffering it here would hit the Vercel response limit again.
    const headers: Record<string, string> = { "Content-Type": response.headers.get("content-type") ?? "application/octet-stream",
      "Cache-Control": NO_STORE, "X-Content-Type-Options": "nosniff" };
    for (const [name, header] of [["content-disposition", "Content-Disposition"], ["content-length", "Content-Length"]] as const) {
      const value = response.headers.get(name); if (value) headers[header] = value;
    }
    return { reply: new Response(response.body, { headers }), exitCode: 0 };
  }
  if (binary) {
    const bytes = await response.arrayBuffer();
    const headers: Record<string, string> = { "Content-Type": "image/png", "Cache-Control": NO_STORE, "X-Content-Type-Options": "nosniff" };
    if (download) {
      headers["Content-Type"] = response.headers.get("content-type") ?? "application/octet-stream";
      const disposition = response.headers.get("content-disposition");
      if (disposition) headers["Content-Disposition"] = disposition;
    }
    return { reply: new Response(bytes, { headers }), exitCode: 0 };
  }
  const invalid = () => ({ reply: json({ error: "invalid_response", message: "Invalid adb response. Retry the command." }, 502), exitCode: -1 });
  let payload: unknown;
  try { payload = await response.json(); } catch { return invalid(); }
  try {
    const result = adbResult(payload);
    // A header, so the agent hint can see it without reading a stdout of up to 5 MB.
    return { reply: "binary_output" in result ? json(result, 200, { "X-Emuly-Output": "binary" }) : json(result), exitCode: result.exit_code };
  } catch { return invalid(); }
}

/** GET /ui with a 2xx runner reply: the tree as the runner sent it. */
export const uiReply = (value: unknown) => json(value);

/** GET /screenshot with a 2xx PNG from the runner. */
export const screenshotReply = (bytes: ArrayBuffer, scale: string | null) => new Response(bytes, { headers: { "Content-Type": "image/png",
  "Cache-Control": NO_STORE, "X-Content-Type-Options": "nosniff", "X-Screenshot-Scale": scale ?? "1" } });

/**
 * Whether the edge answer stands, or the Worker must send the call to Emuly. Reads never run twice
 * in a harmful way, so any read failure goes to Emuly for its exact error. An adb failure goes to Emuly
 * only when the runner says adb did not start (ran: false). The usage batch skips the same calls,
 * because Emuly counts them itself.
 */
export function edgeAnswerStands(route: string, status: number, ran: unknown): boolean {
  if (status >= 200 && status < 300) return true;
  if (route !== "POST /adb") return false;
  if (status === 404 || status === 405) return true;
  return ran !== false;
}
