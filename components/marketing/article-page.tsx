import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Brand } from "@/components/shell/topbar";
import { KeyFacts } from "./key-facts";
import { CodeBlock } from "./code-block";
import { articleJsonLd, type Article, type Block } from "../../lib/articles/article";
import s from "../../app/(marketing)/compare/compare.module.css";

export function articleMetadata(a: Article): Metadata {
  return {
    title: a.title,
    description: a.description,
    keywords: a.keywords,
    alternates: { canonical: a.path, types: { "text/markdown": `${a.path}.md` } },
    openGraph: { type: "article", url: a.path, title: a.title, description: a.description, siteName: "Emuly" },
    twitter: { card: "summary_large_image", title: a.title, description: a.description },
  };
}

/** Turns **bold**, `code` and [text](/path) into elements. Nothing else is parsed. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    const bold = /^\*\*(.+)\*\*$/.exec(part);
    if (bold) return <strong key={i}>{bold[1]}</strong>;
    const code = /^`(.+)`$/.exec(part);
    if (code) return <code key={i}>{code[1]}</code>;
    const link = /^\[(.+)\]\((.+)\)$/.exec(part);
    if (link) return link[2].startsWith("/") ? <Link key={i} href={link[2]}>{link[1]}</Link> : <a key={i} href={link[2]} rel="noopener noreferrer" target="_blank">{link[1]}</a>;
    return part;
  });
}

function BlockView({ block }: { block: Block }) {
  if ("p" in block) return <p>{inline(block.p)}</p>;
  if ("note" in block) return <p className={s.callout}>{inline(block.note)}</p>;
  // The facts line is in the header. The .md copy keeps the full list here.
  if ("facts" in block) return null;
  if ("code" in block) return <CodeBlock code={block.code} title={block.title} />;
  if ("steps" in block) return <ol className={s.steps}>{block.steps.map((x, i) => <li key={i}>{inline(x)}</li>)}</ol>;
  if ("list" in block) return <ul className={s.bullets}>{block.list.map(([k, v]) => <li key={k}><strong>{k}:</strong> {inline(v)}</li>)}</ul>;
  const { head, rows, us } = block.table;
  return <div className={s.tableWrap}>
    <table className={s.table}>
      <thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r[0]} className={r[0] === us ? s.us : undefined}>
        <th scope="row">{r[0]}</th>{r.slice(1).map((c, i) => <td key={i} className={i === r.length - 2 ? s.wrapCell : undefined}>{inline(c)}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

/** The shared guide layout: the same column, type and colors as /compare. */
export function ArticlePage({ article: a }: { article: Article }) {
  return <div className={s.root}>
    <nav className={s.nav} aria-label="Main"><Brand /><div><ThemeToggle /><Link href="/">Home</Link></div></nav>
    <main id="main-content" tabIndex={-1} className={s.article}>
      <header className={s.head}>
        <p className={s.meta}><time>{a.checked}</time> · {a.readMin} min read</p>
        <h1>{a.title}</h1>
        <KeyFacts />
      </header>
      <nav className={s.toc} aria-label="On this page">
        <ul>{a.sections.map(x => <li key={x.id}><a href={`#${x.id}`}>{x.title}</a></li>)}</ul>
      </nav>
      <p className={s.answer}>{inline(a.answer)}</p>
      {a.sections.map(x => <section key={x.id} aria-labelledby={x.id}>
        <h2 id={x.id}>{x.title}</h2>
        {x.blocks.map((b, i) => <BlockView key={i} block={b} />)}
      </section>)}
      {a.faq && <section aria-labelledby="faq">
        <h2 id="faq">FAQ</h2>
        <dl>{a.faq.map(([q, x]) => <div key={q}><dt><strong>{q}</strong></dt><dd>{inline(x)}</dd></div>)}</dl>
      </section>}
      <aside className={s.related} aria-label="Related guides">
        <p className={s.relatedTitle}>Related</p>
        <ul>{a.related.map(r => <li key={r.href}><Link href={r.href}>{r.title}</Link></li>)}</ul>
      </aside>
      <p className={s.end}>Want to try it? <Link href="/">Start a free phone</Link>. It takes one prompt and a GitHub sign-in.</p>
    </main>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd(a)).replace(/</g, "\\u003c") }} />
  </div>;
}
