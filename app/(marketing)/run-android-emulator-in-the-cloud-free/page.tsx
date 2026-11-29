import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { CLOUD_FREE } from "../../../lib/articles/cloud-free";

export const metadata = articleMetadata(CLOUD_FREE);

export default function Page() {
  return <ArticlePage article={CLOUD_FREE} />;
}
