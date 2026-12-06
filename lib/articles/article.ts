/** A guide page made of plain data: the HTML page and its Markdown copy come from the same object,
    so what people read and what agents read never differ.
    Inline text can use **bold** and [links](/path). */

import { factsMarkdown } from "../site-content";

export type Block =
  | { p: string }
  | { list: [string, string][] }
  | { steps: string[] }
  | { table: { head: string[]; rows: string[][]; us?: string } }
  | { code: string; title?: string }
  | { note: string }
  | { facts: true };

export type Section = { id: string; title: string; blocks: Block[] };

export type Article = {
  path: string;
  title: string;
  description: string;
  /** The first paragraph: the direct answer that people and agents read first. */
  answer: string;
  checked: string;
  readMin: number;
  keywords: string[];
  sections: Section[];
  related: { href: string; title: string }[];
  /** ISO date of the last real change, for the sitemap lastmod. */
  updated?: string;
  /** Questions and answers. Rendered as a section and as FAQPage schema. */
  faq?: [string, string][];
};

const trim = (base: string) => base.replace(/\/$/, "");
// Internal links point to the .md copy, so an agent stays in Markdown.
const mdLinks = (text: string, b: string) => text.replace(/\]\((\/[^)]*)\)/g, (_, href: string) => `](${b}${href === "/" ? "/index" : href}.md)`);

function blockMarkdown(block: Block, b: string): string {
  if ("p" in block) return mdLinks(block.p, b);
  if ("note" in block) return `> ${mdLinks(block.note, b)}`;
  if ("list" in block) return block.list.map(([k, v]) => `- **${k}:** ${mdLinks(v, b)}`).join("\n");
  if ("steps" in block) return block.steps.map((s, i) => `${i + 1}. ${mdLinks(s, b)}`).join("\n");
  if ("code" in block) return "```sh\n" + block.code + "\n```";
  if ("facts" in block) return factsMarkdown();
  const { head, rows } = block.table;
  return [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map(r => `| ${r.join(" | ")} |`)].join("\n");
}

export function articleMarkdown(a: Article, base: string) {
  const b = trim(base);
  return `# ${a.title}

${mdLinks(a.answer, b)}

Updated ${a.checked}.

${a.sections.map(s => `## ${s.title}\n\n${s.blocks.map(x => blockMarkdown(x, b)).join("\n\n")}`).join("\n\n")}

## Related

${a.related.map(r => `- [${r.title}](${b}${r.href}.md)`).join("\n")}
- Start a free phone: ${b}
`;
}

export function articleJsonLd(a: Article, base = "https://emuly.xyz") {
  const b = trim(base);
  return [
    { "@context": "https://schema.org", "@type": "TechArticle", headline: a.title, description: a.description,
      url: `${b}${a.path}`, author: { "@type": "Organization", name: "Emuly", url: b } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Emuly", item: b },
      { "@type": "ListItem", position: 2, name: a.title, item: `${b}${a.path}` } ] },
    ...(a.faq ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: a.faq.map(([q, x]) => ({
      "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: x.replace(/\*\*|\[|\]\([^)]*\)/g, "") } })) }] : []),
  ];
}
