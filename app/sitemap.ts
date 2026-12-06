import type { MetadataRoute } from "next";
import { env } from "../lib/env";
import { ARTICLES } from "../lib/articles";

// Change this date when the home, /compare, /faq or /self-host text changes.
const SITE_UPDATED = "2026-12-06";

export default function sitemap(): MetadataRoute.Sitemap {
  const b = env.baseUrl;
  return [
    { url: b, changeFrequency: "weekly", priority: 1, lastModified: SITE_UPDATED },
    ...ARTICLES.map(a => ({ url: `${b}${a.path}`, changeFrequency: "monthly" as const, priority: 0.8, ...(a.updated ? { lastModified: a.updated } : {}) })),
    { url: `${b}/compare`, changeFrequency: "monthly", priority: 0.8, lastModified: SITE_UPDATED },
    { url: `${b}/faq`, changeFrequency: "monthly", priority: 0.8, lastModified: SITE_UPDATED },
    { url: `${b}/changelog`, changeFrequency: "weekly", priority: 0.6, lastModified: SITE_UPDATED },
    { url: `${b}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${b}/self-host`, changeFrequency: "monthly", priority: 0.7, lastModified: SITE_UPDATED },
    { url: `${b}/agent.md`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${b}/llms.txt`, changeFrequency: "weekly", priority: 0.5 },
  ];
}
