import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { APK_ONLINE } from "../../../lib/articles/test-apk-online";

export const metadata = articleMetadata(APK_ONLINE);

export default function Page() {
  return <ArticlePage article={APK_ONLINE} />;
}
