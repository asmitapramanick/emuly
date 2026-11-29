/**
 * The links and proxy summary that runner 43+ pushes (phone/runner/links-notifier.mjs,
 * docs/links-presence-push-plan.md 4.1). Pure, so the page and the server share one parser.
 */

/** First runner that pushes links state. A literal, so the check does not follow RUNNER_VERSION. */
export const LINKS_PUSH_RUNNER = 43;
const LINKS_MAX = 16;

export type LinkSummary = { port: number; route: "ssh" | "relay"; open: boolean };
export type EgressSummary = { mode: "direct" | "laptop"; port: number | null; lock: boolean; laptop_connected: boolean | null; udp: "open" | "blocked" };
export type LinksSummary = { links: LinkSummary[]; egress: EgressSummary };
export type LinksEvent = { seq: number; summary: LinksSummary };
export type LinksResult = "applied" | "already" | "stale";

/** Push needs a new enough runner and a URL the runner can post events to. */
export function linksPushOn(runnerVersion: number | null | undefined, eventsUrl: string | undefined): boolean {
  return typeof runnerVersion === "number" && runnerVersion >= LINKS_PUSH_RUNNER && eventsUrl !== undefined;
}

const isPort = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 65535;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Strict: a bad port, route, mode or type makes it undefined. The result holds only known fields. */
export function parseLinksSummary(value: unknown): LinksSummary | undefined {
  if (!isRecord(value) || !Array.isArray(value.links) || value.links.length > LINKS_MAX || !isRecord(value.egress)) return undefined;
  const links: LinkSummary[] = [];
  const ports = new Set<number>();
  for (const link of value.links as unknown[]) {
    if (!isRecord(link) || !isPort(link.port) || ports.has(link.port) || (link.route !== "ssh" && link.route !== "relay") || typeof link.open !== "boolean") return undefined;
    ports.add(link.port);
    links.push({ port: link.port, route: link.route, open: link.open });
  }
  const { mode, port, lock, laptop_connected: connected, udp } = value.egress;
  if ((mode !== "direct" && mode !== "laptop") || (port !== null && !isPort(port)) || typeof lock !== "boolean"
    || (connected !== null && typeof connected !== "boolean") || (udp !== "open" && udp !== "blocked")) return undefined;
  return { links, egress: { mode, port, lock, laptop_connected: connected, udp } };
}

/** Checks the wire body `{type, seq, links, egress}`. Undefined for a bad shape, so the caller answers 400. */
export function parseLinksEvent(value: Record<string, unknown>): LinksEvent | undefined {
  if (!Number.isSafeInteger(value.seq) || Number(value.seq) < 1) return undefined;
  const summary = parseLinksSummary({ links: value.links, egress: value.egress });
  return summary && { seq: Number(value.seq), summary };
}

/** Retries can arrive out of order: seq orders them. The same body changes nothing. */
export function decideLinksEvent(stored: { seq: number; body: string } | undefined, incoming: { seq: number; body: string }): "apply" | "already" | "stale" {
  if (!stored) return "apply";
  if (incoming.seq < stored.seq) return "stale";
  if (incoming.seq === stored.seq || incoming.body === stored.body) return "already";
  return "apply";
}

/** Reads the `links` map of one /app/events message. One bad summary must not hide the others. */
export function parseLinksMap(value: unknown): Record<string, LinksSummary> {
  const result: Record<string, LinksSummary> = {};
  if (!isRecord(value)) return result;
  for (const [phoneId, summary] of Object.entries(value)) {
    const parsed = parseLinksSummary(summary);
    if (parsed) result[phoneId] = parsed;
  }
  return result;
}
