import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { AGENT_MCP } from "../../../lib/articles/agent-mcp";

export const metadata = articleMetadata(AGENT_MCP);

export default function Page() {
  return <ArticlePage article={AGENT_MCP} />;
}
