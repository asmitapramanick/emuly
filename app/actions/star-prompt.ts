"use server";
import { requireUser } from "../../lib/auth/auth";
import { asyncDb } from "../../lib/data/async-db";
import { saveStarPrompt, type StarPromptEvent } from "../../lib/shared/star-prompt";
import { countStarPrompt } from "../../lib/diagnostics/api-usage-route";

const EVENTS = new Set<StarPromptEvent>(["shown", "closed", "starred"]);

/** One event of the GitHub star toast. Best effort: a failed save never shows an error. */
export async function starPromptEvent(event: StarPromptEvent) {
  if (!EVENTS.has(event)) return;
  const user = await requireUser();
  if (user.authKind === "agent") return;
  try { await saveStarPrompt(asyncDb(), user.id, event); } catch { /* best effort */ }
  try { countStarPrompt(event); } catch { /* best effort */ }
}
