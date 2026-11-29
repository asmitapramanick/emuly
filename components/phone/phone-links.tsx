"use client";
import { useEffect, useState } from "react";
import { Mini, type MiniRow } from "@/components/ui/mini";
import type { LinkSummary, LinksSummary } from "@/lib/phone/links-state";
import { linkOpen } from "@/phone/runner/links-protocol.mjs";

/** The panel keeps the pushed shape. An old runner's GET /links rows are mapped with the runner's own rule. */
type Link = Pick<LinkSummary, "port" | "open"> & { route: string };
type RunnerLink = { port: number; route: string; listening?: boolean; relay_connected?: boolean };
type Egress = { mode?: string; port?: number | null; lock?: boolean; laptop_connected?: boolean | null; udp?: string };

/**
 * The links of this phone. Shown only when a link exists, so
 * the user can see each port that apps on the phone can reach on their computer.
 * When `emuly proxy` runs, an "Internet" row says in plain words where the phone's traffic goes.
 * The details (DNS, UDP, the tunnel kind) sit behind an ⓘ, so the row stays short.
 * `push` (runner 43+): one read on mount, then the runner's pushes come through the dashboard
 * stream (PhoneRefresh dispatches `emuly:links`), so there is no poll. An older runner polls every 30 s.
 */
export function PhoneLinks({ id, running, push = false }: { id: string; running: boolean; push?: boolean }) {
  const [links, setLinks] = useState<Link[]>([]);
  const [egress, setEgress] = useState<Egress>({});
  useEffect(() => {
    if (!running) { setLinks([]); setEgress({}); return; }
    let cancelled = false;
    // Speed: an old runner has no /egress, so every /proxy call fails. Ask once, then stop.
    let proxyMissing = false;
    // A push is newer than the mount read, so a slow mount read must not replace it.
    let pushed = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(`/v1/phones/${encodeURIComponent(id)}/links`, { cache: "no-store" });
        const body = response.ok ? await response.json() as { links?: RunnerLink[] } : {};
        const rows = Array.isArray(body.links) ? body.links.map(link => ({ port: link.port, route: link.route, open: linkOpen(link) })) : [];
        if (!cancelled && !pushed) setLinks(rows);
        // An old runner has no /egress: the proxy row stays hidden.
        if (proxyMissing) return;
        const proxy = await fetch(`/v1/phones/${encodeURIComponent(id)}/proxy`, { cache: "no-store" });
        const mode = proxy.ok ? await proxy.json() as Egress : {};
        if (!proxy.ok) proxyMissing = (await proxy.json().catch(() => ({})) as { error?: string }).error === "runner_update_required";
        if (!cancelled && !pushed) setEgress(mode);
      } catch { /* The next poll tries again; a failed read hides nothing that was shown. */ }
    };
    if (push) {
      const onLinks = (event: Event) => {
        const all = (event as CustomEvent<Record<string, LinksSummary>>).detail ?? {};
        // No summary for this phone yet: keep what the panel shows.
        const summary = Object.hasOwn(all, id) ? all[id] : undefined;
        if (!summary || cancelled) return;
        pushed = true;
        setLinks(summary.links);
        setEgress(summary.egress);
      };
      window.addEventListener("emuly:links", onLinks);
      void load();
      return () => { cancelled = true; window.removeEventListener("emuly:links", onLinks); };
    }
    void load();
    const timer = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [id, running, push]);
  const laptop = egress.mode === "laptop";
  if (!links.length && !laptop) return null;
  const internet: MiniRow[] = !laptop ? [] : egress.laptop_connected
    ? [["Internet", "Through your computer", "Sites see your computer's IP address. Lookups go there too."
      + (egress.udp === "blocked" ? " Other UDP is blocked, so apps use TCP." : "") + " Stop emuly proxy to switch back."]]
    : [["Internet", egress.lock ? "Off until you turn it back on" : "Paused, reconnecting",
      egress.lock ? "The proxy is locked. Run: emuly proxy <phone> off" : "The link to your computer dropped. Nothing goes out directly while it reconnects."]];
  // The proxy's own port is part of the Internet row, so it gets no row of its own.
  const ports: MiniRow[] = links.filter(link => !(laptop && link.port === egress.port)).map(link => [`Port ${link.port}`,
    link.open ? "Open" : "Waiting",
    link.route === "ssh" ? "Through an SSH tunnel from your computer." : "Through the Emuly relay (slower)."]);
  if (!internet.length && !ports.length) return null;
  return <Mini title="Your computer" rows={[...internet, ...ports]} />;
}
