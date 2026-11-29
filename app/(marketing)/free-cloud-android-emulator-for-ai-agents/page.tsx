import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { AI_AGENTS } from "../../../lib/articles/ai-agents";

export const metadata = articleMetadata(AI_AGENTS);

export default function Page() {
  return <ArticlePage article={AI_AGENTS} />;
}
