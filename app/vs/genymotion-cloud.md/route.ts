import { connection } from "next/server";
import { env } from "../../../lib/env";
import { SELF_HOST } from "../../../lib/selfhost";
import { articleMarkdown } from "../../../lib/articles/article";
import { VS_GENYMOTION } from "../../../lib/articles/genymotion";

/** The page as Markdown, for AI agents. */
export async function GET() {
  if (SELF_HOST) await connection();
  return new Response(articleMarkdown(VS_GENYMOTION, env.baseUrl), { headers: { "cache-control": "public, s-maxage=3600", "content-type": "text/markdown; charset=utf-8", vary: "Accept", link: `<${env.baseUrl.replace(/\/$/, "")}/vs/genymotion-cloud>; rel="canonical"` } });
}
