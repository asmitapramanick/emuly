import { getUser } from "../../../../../../lib/auth/auth";
import { findPhone } from "../../../../../../lib/phone/phones";
import { runnerRequest } from "../../../../../../lib/phone/phone-runner";
import { createPhoneScreenApi } from "../../../../../../lib/phone/phone-screen-api";
import { withBytes } from "../../../../../../lib/diagnostics/api-usage-route";

type Context = { params: Promise<{ id: string }> };
const screen = createPhoneScreenApi({ user: getUser, phone: findPhone, runner: runnerRequest });
const handle = async (request: Request, context: Context) => screen(request, (await context.params).id);
// Bytes are counted for Fast Origin Transfer (lib/diagnostics/meter-bytes.ts).
export const GET = withBytes("GET /app/phones/{id}/screen.png", handle);
export const POST = withBytes("POST /app/phones/{id}/screen.png", handle);
