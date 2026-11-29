import { connection } from "next/server";
import { env } from "../../lib/env";
import { SELF_HOST } from "../../lib/selfhost";
import { articleMarkdown } from "../../lib/articles/article";
import { LOW_RAM } from "../../lib/articles/low-ram-laptop";

/** The guide as Markdown, for AI agents. */
export async function GET() {
  if (SELF_HOST) await connection();
  return new Response(articleMarkdown(LOW_RAM, env.baseUrl), { headers: { "cache-control": "public, s-maxage=3600", "content-type": "text/markdown; charset=utf-8", vary: "Accept", link: `<${env.baseUrl.replace(/\/$/, "")}/android-emulator-for-low-ram-laptop>; rel="canonical"` } });
}
