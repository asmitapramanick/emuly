import { asyncDb } from "../../../../lib/data/async-db";
import { env } from "../../../../lib/env";
import { handleRunnerEvent } from "../../../../lib/phone/runner-events";
import { runnerRequest } from "../../../../lib/phone/phone-runner";
import { redact } from "../../../../lib/phone/phone-mutations";
import { countEdgeCall, withBytes } from "../../../../lib/diagnostics/api-usage-route";
import { applyEdgeUsage } from "../../../../lib/phone/edge-usage";
import { recordPhoneAdb, recordPhoneAgentAction } from "../../../../lib/phone/phone-activity";

/** Push events from phone runners (phone/runner/events.mjs). The handler checks the phone signature. */
async function handlePOST(request: Request) {
  return handleRunnerEvent(request, {
    database: asyncDb(), secrets: env.tokenKeys, baseUrl: process.env.EMULY_BASE_URL, redact,
    confirmBooted: async (userId, id) => (await (await runnerRequest(userId, id, "/health")).json()).booted === true,
    edgeUsage: (codespace, records) => applyEdgeUsage(codespace, records, { database: asyncDb(),
      recordAdb: recordPhoneAdb, recordAction: recordPhoneAgentAction, count: countEdgeCall }),
  });
}

// Bytes are counted for Fast Origin Transfer (lib/diagnostics/meter-bytes.ts).
export const POST = withBytes("POST /api/runner/events", handlePOST);
