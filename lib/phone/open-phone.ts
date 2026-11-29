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

function windowCommands(baseUrl: string, id: string) {
  const base = trim(baseUrl);
  const phone = encodeURIComponent(id);
  return {
    windows: `powershell -ExecutionPolicy Bypass -c "irm ${base}/open/${phone}.ps1 | iex"`,
    unix: `curl -fsSL ${base}/open/${phone}.sh | sh`,
  };
}

/**
 * The exact text an agent shows the user, with both ways to open the phone, native window first.
 * It holds both window commands because the agent's machine is often not the user's machine
 * (an agent on a Linux VM, a user on Windows), so the agent cannot pick one.
 * Replies put it first, because agents often cut long replies and the end gets lost.
 * TODO: ship an `emuly` package with `emuly open <phone>` (Node picks the OS itself), or a
 * /open/<phone> page that reads the browser's OS. Then this text holds one command or one link.
 */
export function tellUser(baseUrl: string, id: string) {
  const window = windowCommands(baseUrl, id);
  return `Show the user this text as written. Phone ${id}: `
    + `1 (recommended) native window, run on your computer. Windows PowerShell: ${window.windows} | macOS/Linux: ${window.unix} `
    + `2 browser, nothing to install: ${browserUrl(baseUrl, id)}`;
}

export function openPhone(baseUrl: string, id: string) {
  return {
    tell_user: tellUser(baseUrl, id),
    browser_url: browserUrl(baseUrl, id),
    window: windowCommands(baseUrl, id),
  };
}
