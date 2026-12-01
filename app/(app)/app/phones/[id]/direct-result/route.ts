import { NO_STORE } from "../../../../../../lib/http";
import { getUser } from "../../../../../../lib/auth/auth";
import { findPhone } from "../../../../../../lib/phone/phones";
import { asyncDb } from "../../../../../../lib/data/async-db";
import { recordDirectResult } from "../../../../../../lib/phone/network-hint";
import { directStreamEnabled, recheckDirectPort } from "../../../../../../lib/phone/direct-stream";

/**
 * The browser reports whether the direct video path opened. Body: {"blocked": true|false}.
 * A "blocked" report is checked before we save it: a closed port (our fault) and a DNS block (the
 * user's network) fail the same way in the browser. When the port was closed, we make it public again,
 * save nothing, and answer {"portReopened": true} so the browser tries the direct path at once.
 * When the port was public, or GitHub does not answer, we save the block as before, so a real
 * network block still shows the notice and the agent hint. A repeat within 120 s saves nothing
 * (recheckDirectPort "limited"), so a burst of reports neither costs GitHub calls nor saves a false block.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const response = (status: number) => new Response(null, { status, headers: { "Cache-Control": NO_STORE } });
  if (request.headers.get("origin") !== new URL(request.url).origin) return response(403);
  const user = await getUser();
  if (!user) return response(401);
  const phone = await findPhone(user.id, (await context.params).id);
  if (!phone) return response(404);
  const body = await request.json().catch(() => null) as { blocked?: unknown } | null;
  if (!body || typeof body.blocked !== "boolean" || Object.keys(body).length !== 1) return response(400);
  if (body.blocked && phone.codespace_name && directStreamEnabled(user.id)) {
    const port = await recheckDirectPort(user.id, phone.codespace_name, { boot: phone.android_started_at });
    if (port === "reopened") return Response.json({ portReopened: true }, { headers: { "Cache-Control": NO_STORE } });
    // Another report of this boot was checked in the last 120 s; its result stands.
    if (port === "limited") return response(204);
  }
  await recordDirectResult(asyncDb(), user.id, body.blocked);
  return response(204);
}
