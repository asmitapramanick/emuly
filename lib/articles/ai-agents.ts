import type { Article } from "./article";

const EXAMPLE = `# Create a phone that stops after 30 idle minutes
curl -X POST "$base/v1/phones" -H "Authorization: Bearer $EMULY_KEY" \\
  -H "Content-Type: application/json" -d '{"idle_timeout_min":30}'

# Wait until Android is ready (the server holds the request up to 60 s)
curl "$base/v1/phones/$id?wait_for=ready&timeout_s=60" -H "Authorization: Bearer $EMULY_KEY"

# Read the screen as text, then tap a point
curl "$base/v1/phones/$id/ui" -H "Authorization: Bearer $EMULY_KEY"
curl -X POST "$base/v1/phones/$id/adb" -H "Authorization: Bearer $EMULY_KEY" \\
  -H "Content-Type: application/json" -d '{"args":["shell","input","tap","540","1200"]}'

# Take a screenshot
curl "$base/v1/phones/$id/screenshot" -H "Authorization: Bearer $EMULY_KEY" -o screen.png`;

export const AI_AGENTS: Article = {
  path: "/free-cloud-android-emulator-for-ai-agents",
  title: "Free cloud Android emulator for AI agents",
  description: "Emuly is a free cloud Android emulator that Claude Code, Codex, Cursor and other AI coding agents control through an HTTP API. No install, no card. It runs in your own GitHub Codespace.",
  answer: "Emuly is a free cloud Android emulator that Claude Code, Codex, Cursor and other AI coding agents control through an HTTP API. There is nothing to install and no card. The phone runs in your own GitHub Codespace, on the hours your GitHub plan includes.",
  published: "2026-11-29",
  updated: "2026-12-06",
  readMin: 4,
  keywords: ["free cloud Android emulator for AI agents", "Android emulator API", "Android emulator for Claude Code", "Android emulator for Codex", "Android emulator for Cursor", "hosted Android emulator no install", "Ramus alternative", "Phonebox alternative"],
  sections: [
    { id: "start", title: "How to start", blocks: [
      { steps: [
        "Open [emuly.xyz](/) and click **Copy prompt**.",
        "Paste the prompt into your coding agent.",
        "Sign in to GitHub once when the agent asks. The agent does every other step.",
      ] },
      { p: "The agent installs a small skill that tells it how to use the API. Then it starts a phone, waits for Android, and gives you a link to see the screen in your browser." },
      { p: "In my runs, Claude Code starts an Emuly phone, installs an app and tests the login in about 3 minutes." },
      { facts: true },
    ] },
    { id: "can-do", title: "What your agent can do", blocks: [
      { list: [
        ["Start and stop phones", "Create a phone, wait until Android is ready, and stop it when the task ends."],
        ["See the screen", "Take a screenshot, or read the screen as a text tree of buttons and labels."],
        ["Tap and type", "Send adb input commands: tap, swipe, type text and press keys."],
        ["Install apps", "Install an APK from your computer or from a URL, then open it by package name."],
        ["Move files", "Push files to the phone and pull files from it."],
        ["Record the screen", "Record an MP4 with captions for each step, for example for a pull request."],
      ] },
    ] },
    { id: "api", title: "Example API calls", blocks: [
      { p: "Your agent usually makes these calls for you. They show how simple the API is. Every call uses one key in the `Authorization` header." },
      { code: EXAMPLE, title: "Terminal" },
    ] },
    { id: "options", title: "Other options", blocks: [
      { p: "There are other ways to give an agent an Android phone. Most give a few free minutes, or they need the Android SDK on your computer." },
      { table: { head: ["Option", "Free", "Notes"], us: "Emuly", rows: [
        ["Emuly", "About 30 h a month", "Hosted in your own codespace. HTTP API and agent skill. Android only."],
        ["Local emulator", "Free", "Needs the Android SDK, about 8 GB of RAM and hardware virtualization on your computer."],
        ["[Ramus](https://ramus.dev/pricing)", "30 min a month", "Hosted cloud emulator for agents. 1 device at a time on the free plan."],
        ["[Phonebox](https://phonebox.dev/pricing)", "None", "Hosted MCP server. From $20 a month, $0.06 per phone-minute."],
        ["[TestingBot](https://testingbot.com/pricing)", "100 test minutes", "Browser and Appium testing on real phones and emulators."],
      ], checked: "2026-12-06" } },
      { p: "See the [full comparison of free cloud emulators](/compare)." },
    ] },
    { id: "limits", title: "Limits", blocks: [
      { p: "Emuly runs Android only. It has no iOS and no real phones. A cold boot takes about 2 minutes. Running phones share your Codespaces hours, and Emuly stops an idle phone after the time you set, from 1 minute to 24 hours." },
    ] },
  ],
  related: [
    { href: "/android-emulator-in-github-codespaces", title: "Run Android Studio's emulator in GitHub Codespaces" },
    { href: "/test-apk-online", title: "Install and test an APK online, without a phone" },
    { href: "/compare", title: "Free Android emulators online, compared" },
  ],
};
