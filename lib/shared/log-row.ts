import type { LogPart } from "./fixtures.ts";

/**
 * One row of a phone's Log tab. Lib code builds it (lib/phone/event-row.ts) and the page shows it
 * (components/ui/log-feed.tsx), so the type lives in lib and the UI imports it.
 * `at` is the ISO time used to show when the event happened.
 */
export type LogRow = {
  /** The events row id. The Log tab drops a streamed row it already shows. */
  id?: number;
  time: string; at?: string; ok?: boolean; error?: boolean; parts: LogPart[];
  /** True for a call an agent made. The row starts with an [agent] tag. */
  agent?: boolean;
  /** The stored command. A click on the row shows it under the text. */
  detail?: string;
};
