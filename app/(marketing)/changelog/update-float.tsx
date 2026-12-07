"use client";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { CopyButton } from "@/components/ui/copy-button";
import { UpdateEdge } from "@/components/shell/update-edge";
import s from "./update-float.module.css";

// "Update your agent": a card when the page opens, then after a few seconds it settles into a tab
// on the right edge (a view transition morphs one into the other). The tab opens on hover or focus.
const SETTLE_MS = 5000;

export function UpdateFloat({ prompt, version }: { prompt: string; version: string }) {
  const [docked, setDocked] = useState(false);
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

  if (!docked) return <aside className={s.card} aria-label="Update Emuly">
    <span className={s.version}>New in v{version}</span>
    <strong className={s.title}>Bring your agent up to date</strong>
    <span className={s.sub}>One prompt updates the skill and the CLI.</span>
    <CopyButton className={s.copy} text={prompt} label="Copy update prompt" toast="Copied. Paste it into your coding agent" description="Copy a prompt that updates the Emuly skill and CLI in your agent" />
  </aside>;
  return <UpdateEdge className={s.morph} prompt={prompt} title="Bring your agent up to date" sub={`Skill and CLI to v${version}.`} />;
}
