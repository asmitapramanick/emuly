/** GitHub accepts an idle timeout from 5 to 240 minutes for a codespace. */
export const IDLE_MIN = 5;
export const IDLE_MAX = 240;
/**
 * The idle timeout Emuly sends to GitHub for each new codespace. GitHub does not see taps, video or agent
 * calls: they go through a forwarded port. So Emuly asks for the maximum, and its own idle check
 * (lib/phone/idle-stop.ts) stops the phone after the user's idle_timeout_min. The scheduler runs that
 * check once a minute. Taps, keys and agent calls move it. Watching does not.
 * While a phone is still in use, the scheduler resets GitHub's timer with a keepAlive (lib/phone/keep-awake.ts).
 * https://docs.github.com/en/codespaces/setting-your-user-preferences/setting-your-timeout-period-for-github-codespaces
 */
export const PROVIDER_IDLE_MIN = IDLE_MAX;
/** The keep-awake ping runs this long before GitHub's idle timer would end. */
export const AWAKE_MARGIN_MIN = 30;
/** After a failed ping, try again this soon. The margin leaves room for about 15 tries. */
export const AWAKE_RETRY_MS = 2 * 60_000;

/**
 * Time from the last good keep-awake ping to the next one, for GitHub's idle timeout in minutes.
 * 240 gives 210 min, 30 gives 15, 15 gives 7, 5 gives 2. A bad value counts as IDLE_MIN, the safe value.
 * A short timeout pings at half its length, so the ping never races GitHub's own stop.
 */
export function awakeEveryMs(providerIdleMin: number) {
  const idle = Number.isFinite(providerIdleMin) && providerIdleMin > 0 ? providerIdleMin : IDLE_MIN;
  return Math.max(1, idle - AWAKE_MARGIN_MIN, Math.floor(idle / 2)) * 60_000;
}

/** The idle times shown in settings. Any whole number from IDLE_MIN to IDLE_MAX is also valid. */
export const IDLE_PRESETS = [15, 30, 60, 120, 240] as const;

export function validIdle(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= IDLE_MIN && value <= IDLE_MAX;
}

/** Reads a form value such as "30" and returns minutes, or null when it is not valid. */
export function parseIdle(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value.trim())) return null;
  const minutes = Number(value);
  return validIdle(minutes) ? minutes : null;
}

export function idleLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} h` : `${Math.floor(hours)} h ${minutes % 60} min`;
}
