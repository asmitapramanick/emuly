import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { BROWSERSTACK_ALTERNATIVES } from "../../../../lib/articles/browserstack";

export const metadata = articleMetadata(BROWSERSTACK_ALTERNATIVES);

export default function Page() {
  return <ArticlePage article={BROWSERSTACK_ALTERNATIVES} />;
}
