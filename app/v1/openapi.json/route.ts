import { env } from "@/lib/env";
import { openApiResponse } from "@/lib/v1-index";
import { withApiUsage } from "@/lib/diagnostics/api-usage-route";

/** The OpenAPI 3.1 file for /v1, built from lib/v1-api-spec.ts. No auth. */
function handleGET(request: Request) {
  return openApiResponse(request, env.baseUrl);
}

// Each call is counted anonymously (docs/diagnostics-overhaul-plan.md, Part 3).
export const GET = withApiUsage(handleGET);
