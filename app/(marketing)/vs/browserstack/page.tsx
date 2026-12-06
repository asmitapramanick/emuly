import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { VS_BROWSERSTACK } from "../../../../lib/articles/browserstack";

export const metadata = articleMetadata(VS_BROWSERSTACK);

export default function Page() {
  return <ArticlePage article={VS_BROWSERSTACK} />;
}
