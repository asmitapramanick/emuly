"use client";

import Link from "next/link";
import { useState } from "react";
import type { Faq } from "../../../lib/site-content";
import s from "./faq.module.css";

type Item = Faq & { id: string };

const when = (d: string) => <time className={s.date} dateTime={d}>{formatDate(d)} :</time>;
const formatDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric", timeZone: "UTC" });

/** Search box and one-line questions. Every answer stays in the HTML, so search engines read it. */
export function FaqList({ items }: { items: Item[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter(f => `${f.q} ${f.a}`.toLowerCase().includes(q)) : items;
  return <>
    <label className={s.search}>
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="7" cy="7" r="4.8" /><path d="m10.6 10.6 3.4 3.4" strokeLinecap="round" /></svg>
      <input type="search" placeholder="Search questions..." aria-label="Search questions" value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <ol className={s.list}>
      {items.map(f => <li key={f.id} id={f.id} hidden={!shown.includes(f)}>
        {f.article
          ? <Link href={f.article} className={s.row}>{when(f.date)}<span className={s.q}>{f.q}</span></Link>
          : <details>
            <summary className={s.row}>{when(f.date)}<span className={s.q}>{f.q}</span></summary>
            <p>{f.a}{f.link && <> <Link href={f.link.href}>{f.link.text}</Link>.</>}</p>
          </details>}
      </li>)}
    </ol>
    {shown.length === 0 && <p className={s.empty}>No question matches “{query}”.</p>}
  </>;
}
