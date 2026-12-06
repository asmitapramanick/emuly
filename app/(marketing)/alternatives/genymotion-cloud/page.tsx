import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { GENYMOTION_ALTERNATIVES } from "../../../../lib/articles/genymotion";

export const metadata = articleMetadata(GENYMOTION_ALTERNATIVES);

export default function Page() {
  return <ArticlePage article={GENYMOTION_ALTERNATIVES} />;
}
