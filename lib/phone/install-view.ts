import { installFinished, type AppInstall, type AppInstallStage } from "./phone-apps-contract.ts";
import { parseAppInstall } from "./phone-response.ts";
import { parseLinksMap, type LinksSummary } from "./links-state.ts";
import type { LogRow } from "../shared/log-row.ts";
import { asAgentActionEvent, asDisplay, type AgentActionEvent, type Display } from "./agent-actions-feed.ts";

/** First runner that pushes install state. A literal, so the check does not follow RUNNER_VERSION. */
export const INSTALL_PUSH_RUNNER = 42;
/** Without a push from the runner for this long, the Apps panel asks the server once. */
const BACKSTOP_MS = 60_000;

/** Push needs a new enough runner and a URL the runner can post events to. */
export function installPushOn(runnerVersion: number | null | undefined, eventsUrl: string | undefined): boolean {
  return typeof runnerVersion === "number" && runnerVersion >= INSTALL_PUSH_RUNNER && eventsUrl !== undefined;
}

/** Reads one /app/events message. Throws when `version` is missing, so the caller refreshes. */
export function parseDashboardMessage(value: unknown): {
  version: number; installs: Record<string, AppInstall>; links: Record<string, LinksSummary>; actions: AgentActionEvent[]; display: Display | null;
  log: LogRow[]; changeKey: string | undefined;
} {
  if (!value || typeof value !== "object") throw new Error("Bad dashboard message.");
  const { version, changeKey, installs, links, actions, display, log } = value as Record<string, unknown>;
  if (typeof version !== "number" || !Number.isFinite(version)) throw new Error("Bad dashboard version.");
  const result: Record<string, AppInstall> = {};
  if (installs && typeof installs === "object") {
    for (const [phoneId, install] of Object.entries(installs)) {
      // One bad install must not hide the others.
      try { result[phoneId] = parseAppInstall(install); } catch { /* dropped */ }
    }
  }
  // Agent actions come only with ?phone=. A bad one is dropped and never hides installs or links.
  const parsedActions = Array.isArray(actions) ? actions.flatMap(item => { const action = asAgentActionEvent(item); return action ? [action] : []; }) : [];
  // Log rows come only with ?phone=, like actions. A bad row is dropped.
  const parsedLog = Array.isArray(log) ? log.flatMap(item => { const row = asLogRow(item); return row ? [row] : []; }) : [];
  return { version, changeKey: typeof changeKey === "string" ? changeKey : undefined,
    installs: result, links: parseLinksMap(links), actions: parsedActions, display: asDisplay(display), log: parsedLog };
}

/** A streamed Log row. It needs an id, because the Log tab drops a row it already shows by id. */
export function asLogRow(value: unknown): LogRow | null {
  if (value === null || typeof value !== "object") return null;
  const { id, time, at, ok, error, parts, agent, detail } = value as Record<string, unknown>;
  if (typeof id !== "number" || !Number.isFinite(id) || typeof time !== "string" || !Array.isArray(parts)) return null;
  const goodParts = parts.every(part => part !== null && typeof part === "object"
    && ((part as { type?: unknown }).type === "text" || (part as { type?: unknown }).type === "code")
    && typeof (part as { value?: unknown }).value === "string");
  if (!goodParts) return null;
  return { id, time, parts: parts as LogRow["parts"],
    ...(typeof at === "string" ? { at } : {}), ...(typeof ok === "boolean" ? { ok } : {}),
    ...(typeof error === "boolean" ? { error } : {}), ...(typeof agent === "boolean" ? { agent } : {}),
    ...(typeof detail === "string" ? { detail } : {}) };
}

/** New rows on top, each id once, at most `limit` rows. Rows without an id are server rows and stay. */
export function mergeLogRows(current: readonly LogRow[], incoming: readonly LogRow[], limit = 50): readonly LogRow[] {
  const seen = new Set(current.flatMap(row => row.id === undefined ? [] : [row.id]));
  const fresh = incoming.filter(row => row.id === undefined || !seen.has(row.id));
  // The same array when nothing is new, so React keeps the render.
  return fresh.length ? [...fresh, ...current].slice(0, limit) : current;
}

/** The first message only sets the baseline; the page already shows that data. */
export function dashboardChanged(previous: number | undefined, next: number): boolean {
  return previous !== undefined && previous !== next;
}

/** undefined: no data for this phone, keep what the panel shows. null: the owner dismissed it. */
export function installForPanel(installs: Record<string, AppInstall>, phoneId: string, dismissedId: string | null): AppInstall | null | undefined {
  const install = Object.hasOwn(installs, phoneId) ? installs[phoneId] : undefined;
  if (!install) return undefined;
  return install.id === dismissedId ? null : install;
}

/** A lost push must not leave an install stuck on screen. */
export function backstopDue(lastUpdateAt: number, now: number, stage: AppInstallStage): boolean {
  return !installFinished(stage) && now - lastUpdateAt >= BACKSTOP_MS;
}
