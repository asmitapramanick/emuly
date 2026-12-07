import { systemApi } from "../../../../../../lib/api";
import { withApiUsage } from "@/lib/diagnostics/api-usage-route";

type Context = { params: Promise<{ id: string }> };

/** POST { pem } installs a CA cert for HTTPS inspection; DELETE ?name=<hash>.0 removes it. */
async function handlePOST(request: Request, context: Context) {
  return systemApi().certInstall(request, (await context.params).id);
}
async function handleDELETE(request: Request, context: Context) {
  return systemApi().certRemove(request, (await context.params).id);
}

// Each call is counted anonymously (docs/diagnostics-overhaul-plan.md, Part 3).
export const POST = withApiUsage(handlePOST);
export const DELETE = withApiUsage(handleDELETE);
