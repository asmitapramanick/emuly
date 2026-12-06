import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { ARTICLES } from "../../../lib/articles";

const PAGE = ARTICLES.find(a => a.path === "/vs")!;

export const metadata = articleMetadata(PAGE);

export default function Page() {
  return <ArticlePage article={PAGE} />;
}
