import { systemApi } from "../../../../../../lib/api";
import { withApiUsage } from "@/lib/diagnostics/api-usage-route";

type Context = { params: Promise<{ id: string }> };

/** POST turns on -writable-system, DELETE turns it off. Each change restarts Android. */
async function handlePOST(request: Request, context: Context) {
  return systemApi().writableOn(request, (await context.params).id);
}
async function handleDELETE(request: Request, context: Context) {
  return systemApi().writableOff(request, (await context.params).id);
}

// Each call is counted anonymously (docs/diagnostics-overhaul-plan.md, Part 3).
export const POST = withApiUsage(handlePOST);
export const DELETE = withApiUsage(handleDELETE);
