// Changelog entries for /changelog. Newest first.
// Videos and posters live in the public Vercel Blob store "emuly-media" (bom1), not in git.
// To add one, upload it and set `video` (for example `${MEDIA}/2026-11-18.mp4`) and `poster` (a still image):
//   vercel blob put <file> --pathname changelog/<file> --access public
// The Blob CDN caches files for up to one month, so give a changed file a new name.
const MEDIA = "https://zidvdhk6py3pds0o.public.blob.vercel-storage.com/changelog";
// Each highlight is [bold lead, rest of the sentence, optional prompt to try it].

export type Highlight = [lead: string, rest: string, tryPrompt?: string];

export type ChangelogEntry = {
  date: string; // YYYY-MM-DD
  version: string;
  title: string;
  tags: string[];
  summary: string;
  highlights: Highlight[];
  features?: string[];
  fixes?: string[];
  video?: string;
  poster?: string;
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-12-05", version: "1.9",
    title: "Faster APK installs, writable system and CA certificates",
    tags: ["Speed", "CLI", "Agents"],
    summary: "APKs reach the phone faster, and you can now change the system folder and add your own CA certificates.",
    highlights: [
      ["Faster repeat APK installs", "use the copy already on the phone, so nothing is uploaded again"],
      ["Direct APK uploads", "send local APKs from the CLI and agents straight to the phone"],
      ["Writable system", "with emuly system <phone> writable on|off lets you change Android's /system folder"],
      ["Custom CA certificates", "with emuly cert <phone> install <ca.pem> add your own CA to Android 14+ with no restart, for HTTPS debugging tools"],
      ["Faster app loops", "with emuly dev and adb install --incremental give a quicker build-and-install loop"],
    ],
  },
  {
    date: "2026-11-29", version: "1.8",
    video: `${MEDIA}/2026-11-29.mp4`, poster: `${MEDIA}/2026-11-29.jpg`,
    title: "Live pushes from the phone",
    tags: ["Speed", "Dashboard", "Agents"],
    summary: "The phone now tells Emuly about changes the moment they happen. The dashboard no longer has to ask.",
    highlights: [
      ["Install push", "shows app install progress on the dashboard at once"],
      ["Links push", "keeps the Links panel current without a runner call"],
      ["One events stream", "carries agent actions, so the separate actions stream is gone"],
      ["Quiet renders", "redraw a page only when the shown data changes"],
    ],
    features: [
      "Phone replies give agents one message with the browser link and the window commands",
      "Any /v1 reply tells an old skill that an update is ready",
      "End-to-end checks for runner pushes on a production build",
    ],
  },
  {
    date: "2026-11-28", version: "1.7",
    video: `${MEDIA}/2026-11-28.mp4`, poster: `${MEDIA}/2026-11-28.jpg`,
    title: "Agent errors that say what to do next",
    tags: ["Agents", "API"],
    summary: "Every /v1 error now tells the agent how to fix it, when to retry, or when to ask the user.",
    highlights: [
      ["Actionable errors", "name the fix, the retry limit, or the need for the user"],
      ["Linked docs", "send each error to its own section of the skill's errors page"],
      ["phone_not_ready", "now explains the phone state for apps, screen and stream calls"],
    ],
    fixes: ["Self-host asks gh for the signed-in user's own token, so gh auth switch cannot break it"],
  },
  {
    date: "2026-11-26", version: "1.6",
    video: `${MEDIA}/2026-11-26.mp4`, poster: `${MEDIA}/2026-11-26.jpg`,
    title: "Security and speed hardening",
    tags: ["Security", "Speed", "CLI"],
    summary: "A large review pass across the CLI, the runner and the agent API.",
    highlights: [
      ["Streamed downloads", "let adb pull and bugreport return files of any size",
        "Try a streamed download from my running Emuly phone. Ask me for a file larger than 5 MB on the phone. Use the Emuly adb pull route to download it, then tell me where you saved it and how large it is."],
      ["Safe self-update", "runs only over HTTPS and checks the new CLI before it swaps"],
      ["Fewer database trips", "because agent calls read the phone row once"],
    ],
    features: [
      "A recording in progress downloads when you close the screen",
      "emuly link reconnects at once after a planned relay close",
      "Anonymous diagnostics carry the deploy commit and the CLI version",
    ],
    fixes: [
      "Sign-in rate limits treat an IPv6 /64 as one address",
      "Text input refuses control characters, so a newline cannot run a command",
      "The CLI proxy blocks IPv4-mapped IPv6 addresses in hex form",
      "Two recording starts at the same time make one recording",
      "A 1 GiB APK fits in the staging quota",
    ],
  },
  {
    date: "2026-11-24", version: "1.5",
    video: `${MEDIA}/2026-11-24.mp4`, poster: `${MEDIA}/2026-11-24.jpg`,
    title: "Smarter APK installs and helpful 404s",
    tags: ["CLI", "API"],
    summary: "emuly install picks the best upload route by file size. Unknown API paths point to the right one.",
    highlights: [
      ["Size-aware installs", "pick the adb, upload or chunked route for each APK",
        "Use emuly install to install an APK on a running Emuly phone. Ask me for the APK file and the phone. Tell me the APK size and whether the install succeeded."],
      ["Helpful 404s", "list the nearest /v1 routes for agents"],
      ["Speed Insights", "measure real page speed for visitors"],
    ],
  },
  {
    date: "2026-11-22", version: "1.4",
    video: `${MEDIA}/2026-11-22.mp4`, poster: `${MEDIA}/2026-11-22.jpg`,
    title: "Phones near you",
    tags: ["Speed", "Website"],
    summary: "Each new phone starts in the region closest to you. A new page compares free cloud Android emulators.",
    highlights: [
      ["Nearest region", "for every new phone, detected from your connection"],
      ["Lower latency", "for the dashboard and the event stream"],
    ],
  },
  {
    date: "2026-11-21", version: "1.3",
    video: `${MEDIA}/2026-11-21.mp4`, poster: `${MEDIA}/2026-11-21.jpg`,
    title: "macOS support for agents",
    tags: ["Agents", "Recording"],
    summary: "Agents on macOS can now set up and drive Emuly phones.",
    highlights: [
      ["macOS setup", "in the agent prompt and the playbook"],
      ["Native-quality recordings", "at full screen size"],
      ["First-phone tour", "where the agent lists what it can do",
        "Give me a short tour of what you can do with my Emuly phone. Use an existing running phone and send me its dashboard link. Show me one simple action in Android Settings. Ask before starting or creating a phone."],
    ],
  },
  {
    date: "2026-11-20", version: "1.2",
    video: `${MEDIA}/2026-11-20.mp4`, poster: `${MEDIA}/2026-11-20.jpg`,
    title: "Activity log, file fetch and frame grids",
    tags: ["Agents", "Recording", "Dashboard"],
    summary: "See what each agent did, and give agents better ways to inspect a run.",
    highlights: [
      ["Activity log", "shows a short note from the agent for each call"],
      ["File fetch", "downloads a public HTTPS file straight onto the phone",
        "Ask me for a public HTTPS link to a file and which running Emuly phone to use. Use Emuly file fetch to save the file in the phone's Downloads folder. Tell me the file name and whether the download finished."],
      ["Frame grid", "turns a recording into one image an agent can read",
        "Show me how an Emuly frame grid works. Use a running phone to record a short scroll in Android Settings. Turn the recording into a frame grid and show me the resulting image."],
      ["Idle warning", "arrives 5 minutes before an idle stop"],
    ],
    features: [
      "The skill trims recordings and adds step captions",
      "The skill attaches recordings to GitHub PRs and issues",
      "Boot ready and boot failed events reach Emuly at once",
    ],
  },
  {
    date: "2026-11-19", version: "1.1",
    video: `${MEDIA}/2026-11-19.mp4`, poster: `${MEDIA}/2026-11-19.jpg`,
    title: "Video straight from the phone",
    tags: ["Speed", "Video"],
    summary: "Video can go straight from the phone to your browser. Emuly detects networks that block it.",
    highlights: [
      ["Direct video", "skips the relay when your network allows it"],
      ["Blocked-network notice", "in the UI and as a hint for agents"],
      ["Auto retry", "of the direct path after a network change"],
    ],
    fixes: ["Logout and phone delete close direct streams"],
  },
  {
    date: "2026-11-18", version: "1.0",
    video: `${MEDIA}/2026-11-18.mp4`, poster: `${MEDIA}/2026-11-18.jpg`,
    title: "Phone recording with sound",
    tags: ["Recording", "Audio", "Video"],
    summary: "Record the phone screen as MP4 and hear the phone in your browser.",
    highlights: [
      ["MP4 recording", "from the shared H.264 stream, for agents and the browser",
        "Make a short Emuly screen recording with phone audio. Ask which running phone and app to use. Start the recording when I am ready to play the app audio. Record for about 10 seconds and give me the MP4."],
      ["Phone sound", "live in the browser, with an Opus track in recordings"],
      ["Shared sessions", "so viewers of the same quality use one scrcpy stream"],
      ["Unicode typing", "for agents through a clipboard paste",
        "Show me Unicode typing on a running Emuly phone. Open the search field in Android Settings and type \"Grüße, नमस्ते 👋\" using the Emuly text action. Show me a screenshot of the result."],
    ],
    features: ["A brand refresh with a new icon and smoother hero phone"],
  },
  {
    date: "2026-11-17", version: "0.9",
    video: `${MEDIA}/2026-11-17.mp4`, poster: `${MEDIA}/2026-11-17.jpg`,
    title: "Links and self-updates",
    tags: ["CLI", "Agents"],
    summary: "Open servers from your laptop on the phone. The skill and the CLI keep themselves up to date.",
    highlights: [
      ["emuly link", "brings laptop servers to the phone",
        "Open my local development server on a running Emuly phone. Ask me for the server port and phone. Run emuly link from a machine that can reach the server. Open the linked address in the phone browser and tell me whether the page loads."],
      ["Self-updates", "for the skill and the CLI"],
      ["Instant stop", "for phones"],
    ],
  },
  {
    date: "2026-11-15", version: "0.8",
    video: `${MEDIA}/2026-11-15.mp4`, poster: `${MEDIA}/2026-11-15.jpg`,
    title: "Self-host, phone types and agent tools",
    tags: ["Self-host", "CLI", "Phones", "Agents"],
    summary: "Run Emuly yourself with Docker and the new emuly CLI. Pick a phone type, and let browser agents and T3 Code use your phones.",
    highlights: [
      ["Self-host mode", "for one user, signed in through the gh CLI"],
      ["Docker image", "and compose file, with Podman support"],
      ["emuly CLI", "with up, login and doctor commands"],
      ["Phone types", "from a small phone to a tablet",
        "Help me choose an Emuly phone type for my Android app. Ask what screen sizes I need to test, check the available phone types, and recommend one. Ask me before creating a phone."],
    ],
    features: [
      "WebMCP tools for browser agents",
      "T3 Code detection and a Device panel view",
      "Delete requests get a Don't ask again option",
      "Faster video start and recovery when frames fall behind",
    ],
    fixes: ["Self-host boot, identity caching and deployment safeguards"],
  },
  {
    date: "2026-11-14", version: "0.7",
    video: `${MEDIA}/2026-11-14.mp4`, poster: `${MEDIA}/2026-11-14.jpg`,
    title: "Faster boots and native windows",
    tags: ["Phones", "Website"],
    summary: "Android installs in the codespace prebuild, so phones boot faster. One command opens a phone in its own window, straight from your codespace.",
    highlights: [
      ["Prebuilt Android", "so a new phone skips the install"],
      ["Native phone window", "that connects straight to your codespace, with no server in between",
        "Help me open a running Emuly phone in its own desktop window. Ask which phone to use. Get its native-window command and give me the command for my computer."],
      ["Smarter idle stop", "that counts from the last human or agent action"],
      ["Instant answers", "for delete requests through a long poll"],
    ],
    features: [
      "Clipboard and Open on your computer popovers on the phone screen",
      "Agent logo marquee and a skill-only install on the home page",
    ],
    fixes: [
      "Runner stops stay under the GitHub 100 s limit",
      "The codespace stops when the runner is down",
      "adb arguments refuse line breaks",
    ],
  },
  {
    date: "2026-11-13", version: "0.6",
    video: `${MEDIA}/2026-11-13.mp4`, poster: `${MEDIA}/2026-11-13.jpg`,
    title: "Encryption and sharing",
    tags: ["Security", "Website"],
    summary: "Stronger protection for stored secrets, and share images for social posts.",
    highlights: [
      ["Row-bound encryption", "with support for key rotation"],
      ["Rate limits", "on agent sign-in by the real client IP"],
      ["Share images", "for Open Graph and X"],
    ],
  },
  {
    date: "2026-11-11", version: "0.5",
    video: `${MEDIA}/2026-11-11.mp4`, poster: `${MEDIA}/2026-11-11.jpg`,
    title: "Agents on remote machines",
    tags: ["Agents"],
    summary: "Connect agents that run on remote Linux machines and in Codex.",
    highlights: [
      ["Remote onboarding", "over SSH or Tailscale"],
      ["Codex support", "with its network sandbox, skills folder and remote sign-in"],
    ],
  },
  {
    date: "2026-11-10", version: "0.4",
    video: `${MEDIA}/2026-11-10.mp4`, poster: `${MEDIA}/2026-11-10.jpg`,
    title: "See what the agent does",
    tags: ["Agents", "Video"],
    summary: "Agent taps and swipes show live over the phone screen.",
    highlights: [
      ["Agent cursor", "shows each tap, swipe and action on the live screen",
        "Show me the live agent cursor on a running Emuly phone. Send me the phone link and wait for me to open the live screen. Then open Android Settings and scroll once so I can see the tap and swipe."],
      ["agent-device", "runs in each phone with its own policy and token"],
      ["Screen as text", "through a uiautomator dump",
        "Open Android Settings on a running Emuly phone. Read the screen with a uiautomator dump and show me a few of the labels you found."],
    ],
    fixes: [
      "The agent-device daemon stays alive and the proxy heals itself",
      "The live screen stays connected across window changes",
    ],
  },
  {
    date: "2026-11-09", version: "0.3",
    video: `${MEDIA}/2026-11-09.mp4`, poster: `${MEDIA}/2026-11-09.jpg`,
    title: "The agent API",
    tags: ["Agents", "API", "Security"],
    summary: "AI agents can now list, start, stop and drive phones.",
    highlights: [
      ["Scoped agent keys", "with setup-code and device login"],
      ["Allowlisted adb", "for safe agent control"],
      ["Delete requests", "so the agent asks and you decide"],
      ["emuly-playbook", "the skill agents install to drive phones"],
    ],
    fixes: [
      "A leaked install claim no longer blocks every retry",
      "APK inspection works on older bubblewrap",
    ],
  },
  {
    date: "2026-11-08", version: "0.2",
    video: `${MEDIA}/2026-11-08.mp4`, poster: `${MEDIA}/2026-11-08.jpg`,
    title: "APK installs and stream quality",
    tags: ["Phones", "Video"],
    summary: "Install apps on your phone and choose the stream quality.",
    highlights: [
      ["APK install", "from the phone page",
        "Walk me through installing my own APK from the Emuly dashboard. Ask which running phone to use, send me its link, and show me where to choose the APK and check the install result."],
      ["Stream quality", "as a global setting",
        "Show me how to compare stream quality settings in Emuly. Send me the dashboard link for a running phone and guide me to Display settings. Explain how to switch between Sharp and Saver and check the difference on the live screen."],
      ["Startup diagnostics", "and stronger lifecycle recovery"],
    ],
    fixes: ["Phone actions no longer repeat their notifications"],
  },
  {
    date: "2026-11-07", version: "0.1",
    video: `${MEDIA}/2026-11-07.mp4`, poster: `${MEDIA}/2026-11-07.jpg`,
    title: "Emuly launches",
    tags: ["Launch", "Phones"],
    summary: "Android phones that run in your own GitHub Codespaces and open in the browser.",
    highlights: [
      ["Many phones", "per account, with an hours budget"],
      ["Auto-stop", "retention and webhooks"],
      ["Live screen", "streamed to the browser"],
      ["Minimal access", "GitHub sign-in asks only for the codespace scope"],
    ],
  },
];
