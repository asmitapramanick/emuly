/**
 * The `open_phone` block in phone replies: the browser link, plus the one command that opens the
 * phone in a scrcpy window (the same command as the phone page's computer button, see content/open/).
 * An agent that uses curl, or has no skill yet, learns from this block alone how to show the phone.
 * Pure: the same input gives the same output.
 */

const trim = (baseUrl: string) => baseUrl.replace(/\/$/, "");

export function browserUrl(baseUrl: string, id: string) {
  return `${trim(baseUrl)}/app/phones/${encodeURIComponent(id)}`;
}

export function openPhone(baseUrl: string, id: string) {
  const base = trim(baseUrl);
  const phone = encodeURIComponent(id);
  return {
    browser_url: browserUrl(baseUrl, id),
    window: {
      windows: `powershell -ExecutionPolicy Bypass -c "irm ${base}/open/${phone}.ps1 | iex"`,
      unix: `curl -fsSL ${base}/open/${phone}.sh | sh`,
    },
    tell_user: "When Android is ready, offer both ways to see the phone. 1 (recommended, faster): run the window command for the user's OS "
      + "on the user's computer. It installs scrcpy if needed and opens the phone. 2: browser_url, nothing to install.",
  };
}
