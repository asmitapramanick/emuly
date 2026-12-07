import { skillVersion } from "./agent-runbook.ts";
import { serverCliHash } from "./diagnostics/api-usage.ts";

/**
 * Is the caller's skill or CLI older than the one this server serves? Read from headers only.
 * null: the call sent no version (curl, a script), so it says nothing either way.
 */
export function clientOutdated(headers: Headers): boolean | null {
  const cli = /^cli\/([a-f0-9]{7})$/.exec(headers.get("x-emuly-client") ?? "")?.[1];
  if (cli) { const latest = serverCliHash(); return latest ? cli !== latest : null; }
  const skill = headers.get("x-emuly-skill")?.trim() ?? "";
  if (/^[0-9a-f]{12}$/.test(skill)) return skill !== skillVersion();
  // Skills before the hash version sent a date: always old.
  if (/^\d{4}-\d\d-\d\d(\.\d{1,3})?$/.test(skill)) return true;
  return null;
}
