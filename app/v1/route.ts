import { env } from "@/lib/env";
import { indexResponse } from "@/lib/v1-index";
import { withApiUsage } from "@/lib/diagnostics/api-usage-route";

/** Every /v1 route in one short list, or one route in full with ?route=. No auth: it holds no user data. */
function handleGET(request: Request) {
  return indexResponse(request, env.baseUrl);
}

// Each call is counted anonymously (docs/diagnostics-overhaul-plan.md, Part 3).
export const GET = withApiUsage(handleGET);
