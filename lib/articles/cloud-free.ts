import type { Article } from "./article";

export const CLOUD_FREE: Article = {
  path: "/run-android-emulator-in-the-cloud-free",
  title: "How to run an Android emulator in the cloud for free",
  description: "Run a full Android 16 emulator in the cloud for free, with no install and no card. Emuly starts it in your own GitHub Codespace and shows it in your browser. Steps, costs and limits.",
  answer: "Copy the [Emuly](/) prompt and paste it into your coding agent, such as Claude Code, Codex or Cursor. Sign in to GitHub once. The agent starts an Android 16 emulator in your own GitHub Codespace, on the free hours your GitHub plan includes, and gives you a link to use it in your browser.",
  published: "2026-11-29",
  updated: "2026-12-06",
  readMin: 4,
  keywords: ["free Android emulator in the cloud", "run Android emulator online free", "cloud Android emulator free", "Android emulator in browser", "online Android emulator no install", "free Android emulator online"],
  sections: [
    { id: "steps", title: "Start a phone in 3 steps", blocks: [
      { steps: [
        "Open [emuly.xyz](/) and click **Copy prompt**.",
        "Paste the prompt into your coding agent, such as Claude Code, Codex or Cursor.",
        "Sign in to GitHub once when the agent asks. Android boots in about 2 minutes, and the agent gives you a link to the phone.",
      ] },
      { p: "Open the link in any browser. You tap, type and scroll like on a real phone. Your computer only shows the video, so it needs no Android SDK, no VT-x and little RAM." },
      { facts: true },
    ] },
    { id: "why-free", title: "Why it is free", blocks: [
      { p: "Emuly does not run the phone on its own servers. It runs the phone in a GitHub Codespace on **your** GitHub account. GitHub includes free Codespaces hours in every plan, and Emuly uses those hours." },
      { list: [
        ["GitHub Free", "120 core-hours a month. The phone uses a 4-core machine, so this is about 30 hours of phone time."],
        ["GitHub Pro", "180 core-hours a month, about 45 hours of phone time."],
        ["No card", "Emuly never bills you. If you stay inside your included hours, GitHub does not bill you either."],
      ] },
      { note: "To be safe, keep your Codespaces spending limit at $0 in your GitHub billing settings. Then GitHub stops the phone instead of billing you when the hours run out." },
    ] },
    { id: "what", title: "What you get", blocks: [
      { list: [
        ["Android 16", "A Google APIs x86_64 image with KVM acceleration, so apps open quickly."],
        ["A browser view", "A live video stream of the screen with touch and keyboard input."],
        ["APK installs", "Install from a file or a URL. See [how to test an APK online](/test-apk-online)."],
        ["An API for agents", "Your agent can take screenshots, read the screen, tap and type. See [the guide for AI agents](/free-cloud-android-emulator-for-ai-agents)."],
        ["adb and scrcpy", "Connect your own tools when you want them."],
      ] },
    ] },
    { id: "save-hours", title: "Make your hours last", blocks: [
      { list: [
        ["Stop the phone", "A stopped phone uses no compute hours. It keeps your apps and data."],
        ["Pick a short idle timeout", "Emuly stops an idle phone after the time you set, from 1 minute to 24 hours. A short time saves your hours."],
        ["Delete phones you do not need", "Storage of a stopped phone also counts against your free storage."],
      ] },
    ] },
    { id: "limits", title: "Limits", blocks: [
      { p: "Emuly runs Android only. It has no iOS and no real phones. A cold boot takes about 2 minutes. Banking and some streaming apps refuse to run on an emulator. Running phones share your Codespaces hours." },
    ] },
    { id: "other", title: "Other free options", blocks: [
      { table: { head: ["Option", "Free time", "Notes"], us: "Emuly", rows: [
        ["Emuly", "About 30 h a month", "Android 16 in your own codespace. No card."],
        ["Appetize", "0.5 h a month", "3-minute sessions. Good for short demos."],
        ["BrowserStack App Live", "0.5 h, once", "Real phones. One-time trial."],
        ["Local emulator", "Free", "Needs about 8 GB of RAM and VT-x on your computer."],
      ] } },
      { p: "See the [full comparison of free cloud emulators](/compare)." },
    ] },
  ],
  related: [
    { href: "/test-apk-online", title: "Install and test an APK online, without a phone" },
    { href: "/android-emulator-for-low-ram-laptop", title: "Android emulator for a low-RAM laptop (4 GB or 8 GB)" },
    { href: "/compare", title: "Free Android emulators online, compared" },
  ],
};
