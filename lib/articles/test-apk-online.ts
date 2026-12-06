import type { Article } from "./article";

export const APK_ONLINE: Article = {
  path: "/test-apk-online",
  title: "Install and test an APK online, without a phone",
  description: "How to install and run an Android APK in your browser with no phone and no install: a free cloud emulator, what to check before you upload, and how it compares with other online tools.",
  answer: "To test an APK without a phone, run it on a cloud Android emulator. [Emuly](/) starts a free Android 16 emulator in your own GitHub Codespace and shows it in your browser. You drag in the APK, or your AI agent installs it, and you use the app like on a real phone.",
  published: "2026-11-29",
  updated: "2026-11-29",
  readMin: 4,
  keywords: ["test APK online", "run APK online", "install APK online", "APK emulator online free", "run Android app in browser", "ApkOnline alternative", "test Android app without phone"],
  sections: [
    { id: "steps", title: "Test an APK in 4 steps", blocks: [
      { steps: [
        "Open [emuly.xyz](/) and click **Copy prompt**. Paste it into your coding agent, and sign in to GitHub once.",
        "Wait about 2 minutes while Android boots. The phone opens in your browser.",
        "Give the APK to the phone. Ask your agent to install it from a file or a URL, or use `adb install app.apk` from your computer.",
        "Open the app and test it. Tap, type, rotate and take screenshots, like on a real phone.",
      ] },
      { facts: true },
    ] },
    { id: "what", title: "What you can test", blocks: [
      { list: [
        ["Your own app", "Debug and release builds, with logs from `adb logcat`."],
        ["Large apps", "Install from a direct URL. The phone downloads the file, so your upload speed does not matter."],
        ["Several versions", "Install an update over the old version to test an upgrade."],
        ["Screen sizes", "Pick a phone or a tablet screen when you create the phone."],
        ["A video for a bug report", "Record the screen as an MP4, with a caption for each step."],
      ] },
    ] },
    { id: "safe", title: "Is it safe to upload an APK?", blocks: [
      { p: "The emulator runs in a codespace on your own GitHub account, not on a shared server. Nobody else can see the phone or the files on it. When you delete the phone, GitHub deletes the codespace and everything in it." },
      { note: "Only install APKs from sources you trust. An emulator keeps a bad app away from your own phone, but the app can still reach the internet and any account you sign in to on the emulator." },
    ] },
    { id: "limits", title: "What does not work", blocks: [
      { list: [
        ["iOS apps", "Emuly runs Android only. An .ipa file needs a Mac or an iOS cloud service."],
        ["Some protected apps", "Banking and some streaming apps refuse to run on an emulator."],
        ["Hardware features", "There is no real camera, NFC, fingerprint sensor or phone network."],
        ["ARM-only apps", "The emulator is x86_64. Android translates most ARM apps, but a few native apps do not run."],
      ] },
    ] },
    { id: "compare", title: "Other ways to run an APK online", blocks: [
      { table: { head: ["Tool", "Free time", "Notes"], us: "Emuly", rows: [
        ["Emuly", "About 30 h a month", "Android 16, your own codespace, API for agents."],
        ["Appetize", "0.5 h a month", "3-minute sessions. Good for short demos."],
        ["BrowserStack App Live", "0.5 h, once", "Real phones. One-time trial."],
        ["ApkOnline", "None", "The service is no longer available."],
      ] } },
      { p: "See the [full comparison of free cloud emulators](/compare)." },
    ] },
  ],
  related: [
    { href: "/android-emulator-for-low-ram-laptop", title: "Android emulator for a low-RAM laptop (4 GB or 8 GB)" },
    { href: "/free-cloud-android-emulator-for-ai-agents", title: "Free cloud Android emulator for AI agents" },
    { href: "/compare", title: "Free Android emulators online, compared" },
  ],
};
