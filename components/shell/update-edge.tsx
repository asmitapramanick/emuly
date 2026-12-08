"use client";
import { useState } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import s from "@/components/shell/update-edge.module.css";

/**
 * A tab on the right edge. Hover or keyboard focus slides out a panel with the update prompt.
 * The console shows it only when one of the user's agent keys sent an old skill or CLI version.
 */
export function UpdateEdge({ prompt, title, sub, className = "" }: { prompt: string; title: string; sub: string; className?: string }) {
  // A new key when the panel closes, so the button is back to "Copy" the next time it opens.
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
  return <aside ref={edge} className={`${s.edge} ${className}`} aria-label="Update Emuly">
    <span className={s.tab} aria-hidden="true">Update</span>
    <div className={s.panel}>
      <strong className={s.title}>{title}</strong>
      <span className={s.sub}>{sub}</span>
      <UpdateCopyButton key={round} prompt={prompt} />
    </div>
  </aside>;
}

/** The copy button for the update prompt. The changelog card and this tab share it. */
export function UpdateCopyButton({ prompt }: { prompt: string }) {
  return <CopyButton className={s.copy} text={prompt} label="Copy update prompt" toast="Copied. Paste it into your coding agent"
    description="Copy a prompt that updates the Emuly skill and CLI in your agent" />;
}
