"use client";
import { useEffect, useRef, useState } from "react";
import s from "@/components/interaction.module.css";
import { starPromptEvent } from "@/app/actions/star-prompt";
import type { AppInstall } from "@/lib/phone/phone-apps-contract";

/** The page must be open this long before the toast may show. */
const MIN_ON_PAGE_MS = 30_000;
/** Agent actions seen live on this page that count as a success. */
const ACTIONS_FOR_SUCCESS = 5;

/**
 * "Enjoying Emuly? Give us a star on GitHub." The server renders this only when the toast is due
 * (lib/shared/star-prompt.ts). It shows after a success on this phone: an app install that finishes
 * with `succeeded`, or 5 new agent actions. A failed install resets the count. It never shows in the
 * first 30 s on the page. Events replayed when the stream connects do not count.
 */
export function StarPrompt({ phoneId, repoUrl }: { phoneId: string; repoUrl: string }) {
  const [open, setOpen] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    const mountedAt = Date.now();
    let baseline: number | null = null;
    let actions = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stages = new Map<string, string>();

    const success = () => {
      if (done.current || timer) return;
      const wait = Math.max(0, mountedAt + MIN_ON_PAGE_MS - Date.now());
      timer = setTimeout(() => {
        if (done.current) return;
        done.current = true;
        setOpen(true);
        void starPromptEvent("shown");
      }, wait);
    };
    const failure = () => {
      actions = 0;
      if (timer && !done.current) { clearTimeout(timer); timer = undefined; }
    };

    const onActions = (event: Event) => {
      const feed = (event as CustomEvent<{ phoneId: string; actions?: { id: number }[] } | undefined>).detail;
      if (!feed || feed.phoneId !== phoneId || !Array.isArray(feed.actions)) return;
      const top = Math.max(0, ...feed.actions.map(item => item.id));
      // The first batch is what happened before this page opened.
      if (baseline === null) { baseline = top; return; }
      const fresh = feed.actions.filter(item => item.id > baseline!).length;
      baseline = Math.max(baseline, top);
      actions += fresh;
      if (actions >= ACTIONS_FOR_SUCCESS) success();
    };
    const onInstalls = (event: Event) => {
      const install = (event as CustomEvent<Record<string, AppInstall> | undefined>).detail?.[phoneId];
      if (!install) return;
      const before = stages.get(install.id);
      stages.set(install.id, install.stage);
      // An install seen first as finished happened before this page opened.
      if (before === undefined || before === install.stage) return;
      if (install.stage === "succeeded") success();
      else if (["failed", "cancelled", "expired", "interrupted"].includes(install.stage)) failure();
    };

    window.addEventListener("emuly:actions", onActions);
    window.addEventListener("emuly:installs", onInstalls);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("emuly:actions", onActions);
      window.removeEventListener("emuly:installs", onInstalls);
    };
  }, [phoneId]);

  if (!open) return null;
  const close = (event: "closed" | "starred") => { setOpen(false); void starPromptEvent(event); };
  return <div className={s.toasts} aria-live="polite">
    <div className={`${s.toast} ${s.starToast}`} role="status">
      <span>Enjoying Emuly? Give us a star on GitHub.</span>
      <a className={s.starButton} href={repoUrl} target="_blank" rel="noreferrer" onClick={() => close("starred")}>Star on GitHub</a>
      <button aria-label="Close" onClick={() => close("closed")}>×</button>
    </div>
  </div>;
}
