"use client";

import Script from "next/script";
import { useEffect } from "react";

type Uj = Record<string, (...args: unknown[]) => unknown>;

/** The UserJot launcher (feedback, roadmap, changelog). The server signs `token`, so the
    widget knows who the user is without a sign-in and without one more network trip. */
export function UserJotWidget({ projectId, token }: { projectId: string; token: string | null }) {
  useEffect(() => {
    const w = window as unknown as { uj?: Uj; $ujq?: unknown[][] };
    // The queue proxy from the UserJot install snippet: calls wait until the SDK loads.
    w.uj ||= new Proxy({}, { get: (_, p) => p === "then" ? 0 : (...a: unknown[]) => { (w.$ujq ||= []).push([p, ...a]); } }) as Uj;
    w.uj.init(projectId, { widget: { position: "right", theme: "light" } });
    if (token) w.uj.identify({ token });
  }, [projectId, token]);
  return <Script type="module" src="https://cdn.userjot.com/sdk/v3/uj.js" strategy="afterInteractive" />;
}
