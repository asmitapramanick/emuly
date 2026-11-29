import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { CODESPACES } from "../../../lib/articles/codespaces";

export const metadata = articleMetadata(CODESPACES);

export default function Page() {
  return <ArticlePage article={CODESPACES} />;
}
