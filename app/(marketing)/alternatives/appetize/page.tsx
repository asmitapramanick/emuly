import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { APPETIZE_ALTERNATIVES } from "../../../../lib/articles/appetize";

export const metadata = articleMetadata(APPETIZE_ALTERNATIVES);

export default function Page() {
  return <ArticlePage article={APPETIZE_ALTERNATIVES} />;
}
