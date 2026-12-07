import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { VS_APPETIZE } from "../../../../lib/articles/appetize";

export const metadata = articleMetadata(VS_APPETIZE);

export default function Page() {
  return <ArticlePage article={VS_APPETIZE} />;
}
