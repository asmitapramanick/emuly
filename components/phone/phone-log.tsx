"use client";
import { useEffect, useState } from "react";
import { LogFeed, type LogRow } from "@/components/ui/log-feed";
import { mergeLogRows } from "@/lib/phone/install-view";

/** The Log tab. New rows of this phone come in the page stream (`emuly:log` from PhoneRefresh),
    so a new row needs no page render. A server render brings fresh rows, and they win. */
export function PhoneLog({ phoneId, rows, running }: { phoneId: string; rows: LogRow[]; running: string }) {
  const [shown, setShown] = useState<{ base: LogRow[]; rows: readonly LogRow[] }>({ base: rows, rows });
  // Reset during render, not in an effect, so the new server rows show in the same paint.
  const current = shown.base === rows ? shown : { base: rows, rows };
  if (current !== shown) setShown(current);
  useEffect(() => {
    const onLog = (event: Event) => {
      const detail = (event as CustomEvent<{ phoneId: string; rows: LogRow[] }>).detail;
      if (detail.phoneId !== phoneId || !detail.rows.length) return;
      setShown(value => ({ base: value.base, rows: mergeLogRows(value.rows, detail.rows) }));
    };
    window.addEventListener("emuly:log", onLog);
    return () => window.removeEventListener("emuly:log", onLog);
  }, [phoneId]);
  return <LogFeed rows={current.rows} live={false} running={running} emptyMessage="No activity yet." />;
}
