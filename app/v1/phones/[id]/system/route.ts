import { systemApi } from "../../../../../lib/api";
import { withApiUsage } from "@/lib/diagnostics/api-usage-route";

type Context = { params: Promise<{ id: string }> };

/** Writable system flag and installed CA certs (docs/writable-system-plan.md). */
async function handleGET(request: Request, context: Context) {
  return systemApi().status(request, (await context.params).id);
}

// Each call is counted anonymously (docs/diagnostics-overhaul-plan.md, Part 3).
export const GET = withApiUsage(handleGET);
