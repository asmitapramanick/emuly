import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { randomId } from "../../../lib/auth/crypto";
import { env } from "../../../lib/env";
import { cookieName, cookieOptions } from "../../../lib/auth/auth-cookies";
import { safeNext } from "../../../lib/auth/next-path";
import { githubAuthorizeUrl } from "../../../lib/auth/github-authorize";

export async function GET(request: NextRequest) {
  const store = await cookies();
  const state = randomId();
  store.set(cookieName("state"), state, cookieOptions(10 * 60));
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  store.set(cookieName("next"), next ?? "", cookieOptions(next ? 10 * 60 : 0));
  const url = githubAuthorizeUrl({ clientId: env.clientId, baseUrl: env.baseUrl, state,
    switchAccount: request.nextUrl.searchParams.get("switch") === "1" });
  const response = NextResponse.redirect(url, 302);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
