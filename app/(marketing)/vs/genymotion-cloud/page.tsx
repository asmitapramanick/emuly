import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { VS_GENYMOTION } from "../../../../lib/articles/genymotion";

export const metadata = articleMetadata(VS_GENYMOTION);

export default function Page() {
  return <ArticlePage article={VS_GENYMOTION} />;
}
