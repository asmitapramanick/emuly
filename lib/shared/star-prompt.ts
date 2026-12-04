import type { DatabaseQueries } from "../data/async-database.ts";

/**
 * The GitHub star toast on the phone page: "Enjoying Emuly? Give us a star on GitHub."
 * It shows after a success on the phone (components/phone/star-prompt.tsx). Rules:
 * - Not on the user's first day.
 * - At most MAX_SHOWS times. After each show, it waits GAP_MS before it may show again.
 * - A click on Star ends it for good.
 * The show is saved when the toast appears, so a page reload does not show it again.
 */
export const MAX_SHOWS = 3;
export const GAP_MS = 3 * 86_400_000;
const FIRST_DAY_MS = 86_400_000;

export type StarPromptRow = { shown: number; nextAt: string | null; done: boolean; userCreatedAt: string };
export type StarPromptEvent = "shown" | "closed" | "starred";

export function starPromptDue(row: StarPromptRow, now = Date.now()): boolean {
  if (row.done || row.shown >= MAX_SHOWS) return false;
  const created = Date.parse(row.userCreatedAt);
  if (!Number.isFinite(created) || now - created < FIRST_DAY_MS) return false;
  return !row.nextAt || now >= Date.parse(row.nextAt);
}

export async function starPrompt(database: DatabaseQueries, userId: number, now = Date.now()): Promise<boolean> {
  const row = (await database.execute({ sql: `SELECT u.created_at, d.star_prompt_shown, d.star_prompt_next_at, d.star_prompt_done
    FROM users u LEFT JOIN display_settings d ON d.user_id = u.id WHERE u.id = ?`, args: [userId] })).rows[0];
  if (!row) return false;
  return starPromptDue({ shown: Number(row.star_prompt_shown ?? 0), nextAt: (row.star_prompt_next_at as string | null) ?? null,
    done: Number(row.star_prompt_done ?? 0) === 1, userCreatedAt: typeof row.created_at === "string" ? row.created_at : "" }, now);
}

/** Saves one event. "closed" needs no write: the show already set the next time. */
export async function saveStarPrompt(database: DatabaseQueries, userId: number, event: StarPromptEvent, now = Date.now()) {
  if (event === "shown") {
    const next = new Date(now + GAP_MS).toISOString();
    await database.execute({ sql: `INSERT INTO display_settings (user_id, star_prompt_shown, star_prompt_next_at) VALUES (?, 1, ?)
      ON CONFLICT(user_id) DO UPDATE SET star_prompt_shown = star_prompt_shown + 1, star_prompt_next_at = excluded.star_prompt_next_at`, args: [userId, next] });
  } else if (event === "starred") {
    await database.execute({ sql: `INSERT INTO display_settings (user_id, star_prompt_done) VALUES (?, 1)
      ON CONFLICT(user_id) DO UPDATE SET star_prompt_done = 1`, args: [userId] });
  }
}
