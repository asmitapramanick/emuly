import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { LOW_RAM } from "../../../lib/articles/low-ram-laptop";

export const metadata = articleMetadata(LOW_RAM);

export default function Page() {
  return <ArticlePage article={LOW_RAM} />;
}
