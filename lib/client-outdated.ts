import { skillVersion } from "./agent-runbook.ts";
import { serverCliHash } from "./diagnostics/api-usage.ts";

/** The skill and CLI versions a call sent. null: that header was missing or not a version. */
export type ClientVersions = { cli: string | null; skill: string | null };

/** What an agent key last sent, as stored in agent_keys. */
export type KeyVersions = { cli_version: string | null; skill_version: string | null };

/** Reads the version headers. The CLI sends cli/<7 hex>; the skill sends 12 hex, or a date before the hash. */
export function clientVersions(headers: Headers): ClientVersions {
  const cli = /^cli\/([a-f0-9]{7})$/.exec(headers.get("x-emuly-client") ?? "")?.[1] ?? null;
  const raw = headers.get("x-emuly-skill")?.trim() ?? "";
  const skill = /^[0-9a-f]{12}$/.test(raw) || /^\d{4}-\d\d-\d\d(\.\d{1,3})?$/.test(raw) ? raw : null;
  return { cli, skill };
}

/** The versions this server serves now. Each deploy that changes the skill or the CLI changes them. */
export function latestVersions(): ClientVersions {
  return { cli: serverCliHash(), skill: skillVersion() };
}

/**
 * Is this key's agent behind the live version? Compared at read time, so a new release makes every
 * earlier version old without any write. A key with no stored version made its last calls before
 * versions were stored (8 Dec 2026), so it counts as old. A key that only uses plain curl also has
 * none and shows the tab until it uses the skill or the CLI once: an accepted trade-off.
 */
export function keyOutdated(key: KeyVersions, latest: ClientVersions): boolean {
  if (!key.cli_version && !key.skill_version) return true;
  if (key.cli_version && latest.cli && key.cli_version !== latest.cli) return true;
  return Boolean(key.skill_version && latest.skill && key.skill_version !== latest.skill);
}
