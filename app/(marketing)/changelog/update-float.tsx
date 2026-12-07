"use client";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { CopyButton } from "@/components/ui/copy-button";
import s from "./update-float.module.css";

// "Update your agent": a card when the page opens, then after a few seconds it settles into a tab
// on the right edge (a view transition morphs one into the other). The tab opens on hover or focus.
const SETTLE_MS = 5000;

export function UpdateFloat({ prompt, version }: { prompt: string; version: string }) {
  const [docked, setDocked] = useState(false);
  // A new key when the docked panel closes, so the button is back to "Copy" the next time it opens.
  const [round, setRound] = useState(0);
  // A ref callback (React 19 runs the returned cleanup) attaches the listeners when the tab mounts.
  const edge = (el: HTMLElement | null) => {
    if (!el) return;
    const reset = () => setRound(r => r + 1);
    const blur = (event: FocusEvent) => { if (!el.contains(event.relatedTarget as Node | null)) reset(); };
    el.addEventListener("pointerleave", reset);
    el.addEventListener("focusout", blur);
    return () => { el.removeEventListener("pointerleave", reset); el.removeEventListener("focusout", blur); };
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      const dock = () => flushSync(() => setDocked(true));
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      // A hidden tab aborts a view transition before it runs the update, so dock without one then.
      if (reduce || document.hidden || !("startViewTransition" in document)) { dock(); return; }
      document.startViewTransition(dock).ready.catch(() => {});
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);

  const copy = <CopyButton key={round} className={s.copy} text={prompt} label="Copy update prompt" toast="Copied. Paste it into your coding agent" description="Copy a prompt that updates the Emuly skill and CLI in your agent" />;
  if (!docked) return <aside className={s.card} aria-label="Update Emuly">
    <span className={s.version}>New in v{version}</span>
    <strong className={s.title}>Bring your agent up to date</strong>
    <span className={s.sub}>One prompt updates the skill and the CLI.</span>
    {copy}
  </aside>;
  return <aside ref={edge} className={s.edge} aria-label="Update Emuly">
    <span className={s.tab} aria-hidden="true">Update</span>
    <div className={s.panel}>
      <strong className={s.title}>Bring your agent up to date</strong>
      <span className={s.sub}>Skill and CLI to v{version}.</span>
      {copy}
    </div>
  </aside>;
}
