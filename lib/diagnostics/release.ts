import { archivedCommit } from "./archived-commit.ts";

/**
 * The commit of the running code, short form, or "unknown". Vercel sets VERCEL_GIT_COMMIT_SHA on each deploy.
 * A copy made with `git archive` (the scheduler VM, self-host) carries its own commit in archived-commit.ts,
 * so it can never report an old release. EMULY_RELEASE is the last fallback, for a copy made another way.
 */
export function releaseId(): string {
  for (const value of [process.env.VERCEL_GIT_COMMIT_SHA, archivedCommit, process.env.EMULY_RELEASE]) {
    if (value && /^[a-f0-9]{7,40}$/.test(value)) return value.slice(0, 7);
  }
  return "unknown";
}
