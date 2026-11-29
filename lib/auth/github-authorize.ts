/**
 * The GitHub sign-in link. Login asks for `codespace` only, with no way to add more. That scope cannot
 * read GitHub's billing usage, so the quota strip counts only Emuly phone runs (see docs/BILLING-USAGE.md).
 */
export function githubAuthorizeUrl(input: { clientId: string; baseUrl: string; state: string; switchAccount: boolean }): URL {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: `${input.baseUrl}/auth/callback`,
    scope: "codespace",
    state: input.state,
    allow_signup: "true",
    // "Not you?" on the login page: let the user pick another GitHub account.
    ...(input.switchAccount ? { prompt: "select_account" } : {}),
  }).toString();
  return url;
}
