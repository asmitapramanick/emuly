import { agentPhoneApi } from "../../../../../lib/api";
import { withApiUsage } from "@/lib/diagnostics/api-usage-route";

type Context = { params: Promise<{ id: string }> };

/**
 * One TalkBack step for agents: on, off, status, next, previous, activate and more.
 * See docs/talkback-plan.md and content/skills/emuly-playbook/references/tasks/screenshots.md.
 */
async function handlePOST(request: Request, context: Context) {
  const { id } = await context.params;
  return agentPhoneApi().talkback(request, id);
}

// Each call is counted anonymously (docs/diagnostics-overhaul-plan.md, Part 3).
export const POST = withApiUsage(handlePOST);
