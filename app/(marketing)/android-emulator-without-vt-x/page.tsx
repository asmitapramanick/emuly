import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { NO_VTX } from "../../../lib/articles/without-vt-x";

export const metadata = articleMetadata(NO_VTX);

export default function Page() {
  return <ArticlePage article={NO_VTX} />;
}
