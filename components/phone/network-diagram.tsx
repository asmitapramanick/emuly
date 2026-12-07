import s from "@/components/phone/network-diagram.module.css";

const FAST = "M104 62 C160 30 240 30 296 62";
const RELAY = "M104 84 C150 128 250 128 296 84";

/** The two video paths: the fast direct one stops at the user's network; the relay works, slower. */
export function NetworkDiagram() {
  return <svg className={s.svg} viewBox="0 0 400 140" width="100%" role="img" aria-label="The fast path stops at your network. The video goes through a slower relay.">
    <defs>
      <filter id="nd-soft" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0f172a" floodOpacity=".12" /></filter>
    </defs>

    {/* Paths under the devices */}
    <path d={FAST} className={s.fastLine} />
    <path d={RELAY} className={s.relayTrack} />
    <path d={RELAY} className={s.relayFlow} />

    {/* Laptop */}
    <g transform="translate(28 46)" filter="url(#nd-soft)">
      <rect x="6" y="0" width="64" height="42" rx="5" className={s.device} />
      <rect x="11" y="5" width="54" height="31" rx="2.5" className={s.screen} />
      <path d="M33 14 l11 6.5 -11 6.5z" className={s.ink} />
      <path d="M0 45 h76 l-5 6 h-66z" className={s.device} />
    </g>
    <text x="66" y="118" textAnchor="middle" className={s.label}>Browser</text>

    {/* Phone */}
    <g transform="translate(310 30)" filter="url(#nd-soft)">
      <rect x="8" y="0" width="44" height="78" rx="9" className={s.device} />
      <rect x="12" y="5" width="36" height="64" rx="5" className={s.screen} />
      <rect x="24" y="72" width="12" height="2.4" rx="1.2" className={s.bar} />
    </g>
    <text x="340" y="126" textAnchor="middle" className={s.label}>Phone</text>

    {/* Wall on the fast path */}
    <g transform="translate(200 38)">
      <circle r="13" className={s.wall} />
      <path d="M-4.5 -4.5 l9 9 M4.5 -4.5 l-9 9" className={s.wallX} />
    </g>
    <text x="200" y="14" textAnchor="middle" className={s.tagBad}>Direct · blocked</text>
    {[0, 1, 2].map(i => <circle key={i} r="3" className={s.fastDot} style={{ animationDelay: `${i * 0.55}s` }} />)}

    {/* Relay */}
    <g transform="translate(200 117)" filter="url(#nd-soft)">
      <rect x="-22" y="-12" width="44" height="24" rx="7" className={s.relay} />
      <circle cx="-11" cy="0" r="2" className={s.ink} /><circle cx="-4" cy="0" r="2" className={s.inkSoft} />
    </g>
    <text x="200" y="139" textAnchor="middle" className={s.tagOk}>Relay · slower</text>
    {[0, 1, 2].map(i => <circle key={i} r="3" className={s.relayDot} style={{ animationDelay: `${i * 1.2}s` }} />)}
  </svg>;
}
