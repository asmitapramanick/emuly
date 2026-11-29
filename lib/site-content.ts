/** Public text for the landing page, its Markdown copy, llms.txt and the JSON-LD.
    One source, so the HTML page and the Markdown that AI agents read never differ. */

export const SITE_NAME = "Emuly";
export const SITE_TITLE = "Emuly — a free Android emulator in the cloud";
export const SITE_DESCRIPTION =
  "Run an Android emulator in the cloud, for free. Use the Codespaces hours included in your GitHub plan. Paste one prompt into your coding agent.";
export const REPO_URL = "https://github.com/codewarnab/emuly";

/** `date` is when the answer was last updated, as YYYY-MM-DD.
    `article` is a full page for the question. On /faq the question opens that page instead of the short answer. */
export type Faq = { q: string; a: string; date: string; article?: string; link?: { href: string; text: string } };

export const FAQS: Faq[] = [
  { q: "How do I run an Android emulator in the cloud for free?", date: "2026-11-28", article: "/run-android-emulator-in-the-cloud-free", a: "Copy the Emuly prompt and paste it into your coding agent, such as Claude Code, Codex or Cursor. The agent asks you to sign in to GitHub once. Then it starts an Android emulator in your own GitHub Codespace, on the free hours your GitHub plan includes." },
  { q: "How does it compare to BrowserStack, Appetize or Genymotion?", article: "/compare", date: "2026-10-14", a: "Those services give a one-time trial or a few free minutes a month. Emuly gives about 30 hours a month on GitHub Free, because it uses your own Codespaces hours. They do more in other areas, such as real phones or iOS.", link: { href: "/compare", text: "See the full comparison" } },
  { q: "Can I host it myself?", date: "2026-10-02", article: "/self-host", a: "Yes. One Docker container runs the whole app on your machine, with your own GitHub account. Your agent does the setup from one prompt. You only sign in to GitHub.", link: { href: "/self-host", text: "See how self-hosting works" } },
  { q: "Is there a free cloud Android emulator for AI agents?", date: "2026-11-29", article: "/free-cloud-android-emulator-for-ai-agents", a: "Yes. Emuly is a free cloud Android emulator that Claude Code, Codex, Cursor and other agents control through an HTTP API, with no install." },
  { q: "How do I run Android Studio's emulator in GitHub Codespaces?", date: "2026-11-29", article: "/android-emulator-in-github-codespaces", a: "Use a 4-core codespace with /dev/kvm, install the SDK command-line tools and an x86_64 image, and boot the emulator headless. Emuly does every step for you." },
  { q: "How do I install and test an APK online, without a phone?", date: "2026-11-29", article: "/test-apk-online", a: "Run the APK on a free cloud Android emulator such as Emuly. It shows the phone in your browser, and you install the APK with your agent or adb." },
  { q: "Which Android emulator works on a low-RAM laptop (4 GB or 8 GB)?", date: "2026-11-29", article: "/android-emulator-for-low-ram-laptop", a: "On 4 GB, use a real phone or a cloud emulator such as Emuly. On 8 GB, a local emulator can work with small settings, but it is slow." },
  { q: "Can I run an Android emulator without VT-x or virtualization?", date: "2026-11-29", article: "/android-emulator-without-vt-x", a: "Not locally at a usable speed. Turn VT-x or AMD-V on in the BIOS, or use a real phone or a cloud emulator such as Emuly, which runs the virtualization on a remote machine." },
];

/** Short facts near the top of each public page and its Markdown copy. Agents copy this block. */
export const KEY_FACTS: [string, string][] = [
  ["Price", "Free. It uses the Codespaces hours in your GitHub plan."],
  ["Free time", "About 30 hours a month on GitHub Free, about 45 on GitHub Pro"],
  ["Platform", "Android 16 emulator with hardware acceleration (KVM). No iOS."],
  ["Install", "Nothing on your computer. No Android SDK."],
  ["Control", "Browser, HTTP API, CLI, adb and scrcpy"],
  ["Agents", "Claude Code, Codex, Cursor, GitHub Copilot and any agent that can send HTTP requests"],
  ["Source", "Open source, MIT license"],
];
/** The same facts in a few words each, for the one-line summary on HTML pages. */
export const SHORT_FACTS = ["Free", "About 30 h a month", "Android 16", "No install", "HTTP API for agents", "Open source"];
export const factsMarkdown = () => KEY_FACTS.map(([k, v]) => `- **${k}:** ${v}`).join("\n");

/** GET /faq.md: every question and answer. */
export function faqPageMarkdown(base: string) {
  const b = base.replace(/\/$/, "");
  return `# Emuly FAQ

${FAQ_DESCRIPTION}

${factsMarkdown()}

${FAQS.map(f => `## ${f.q}\n\n${f.a}${f.link ? ` [${f.link.text}](${b}${f.link.href}.md).` : ""}`).join("\n\n")}

## Links

- Start a free phone: ${b}
- Free cloud Android emulator for AI agents: ${b}/free-cloud-android-emulator-for-ai-agents.md
- Compare free cloud emulators: ${b}/compare.md
`;
}

/** How many questions the landing page shows. The rest live on /faq. */
export const LANDING_FAQ_COUNT = 5;
export const FAQ_TITLE = "Emuly FAQ — free Android emulator in the cloud";
export const FAQ_DESCRIPTION = "Answers about Emuly: cost, limits, speed, GitHub permissions, AI agents and self-hosting.";
/** A stable anchor id for a question, such as "is-it-really-free". */
export const faqId = (q: string) => q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const trim = (base: string) => base.replace(/\/$/, "");
const faqMarkdown = (base: string) =>
  FAQS.map(f => `### ${f.q}\n\n${f.a}${f.link ? ` [${f.link.text}](${trim(base)}${f.link.href}.md).` : ""}`).join("\n\n");

/** The landing page as Markdown: GET /index.md, or GET / with Accept: text/markdown. */
export function homeMarkdown(base: string) {
  const b = trim(base);
  return `# Run an Android emulator in the cloud. Free.

${SITE_DESCRIPTION}

${factsMarkdown()}

Emuly runs a real Android emulator in your own GitHub Codespace, with KVM hardware acceleration. It uses the hours your GitHub plan already includes, so there is nothing to pay. Use the phone in the browser, with adb and scrcpy, or let an AI coding agent drive it over the HTTP API.

## Get started

Paste the setup prompt into any coding agent: ${b}/agent.md

Or install the agent skill: \`npx skills add ${b}\`

Works with Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, Windsurf, Cline, Roo Code, OpenCode, Devin, Zed, Kiro and other agents.

## The essentials

- **Free**: uses your Codespaces hours. No card.
- **Safe to stop**: only deleting it erases the phone.
- **Your way**: use it in the browser, or with adb and scrcpy.

## Questions

${faqMarkdown(b)}

## Links

- Free cloud Android emulator for AI agents: ${b}/free-cloud-android-emulator-for-ai-agents.md
- All questions: ${b}/faq.md
- Self-host: ${b}/self-host.md
- Compare free cloud Android emulators: ${b}/compare.md
- Source code: ${REPO_URL}
`;
}

export function selfHostMarkdown(base: string, setupPrompt: string) {
  return `# Self-host Emuly

Run Emuly on your own machine. Your coding agent does the setup. You sign in.

1. You: paste the prompt below into your coding agent.
2. Agent: runs the Docker container.
3. You: sign in to GitHub.
4. Agent: phones are ready.

## Setup prompt

\`\`\`text
${setupPrompt}
\`\`\`

Manual guide: ${REPO_URL}/blob/main/docs/SELF-HOST.md

Back to home: ${trim(base)}/index.md
`;
}

/** GET /llms.txt, in the llmstxt.org format. */
export function llmsTxt(base: string, skillUrl: string) {
  const b = trim(base);
  return `# ${SITE_NAME}

> ${SITE_DESCRIPTION}

Emuly gives you and your AI agents a free Android emulator in the cloud. Each phone runs in the user's own GitHub Codespace with KVM acceleration. Agents control it over an HTTP API: screenshots, UI tree, taps, text, APK installs, adb and screen recording.

## Docs

- [Home](${b}/index.md): what Emuly is, and common questions
- [Agent setup prompt](${b}/agent.md): paste this into a coding agent to get a phone
- [Agent playbook](${skillUrl}): how an agent starts, drives and stops phones over the API
- [Free cloud Android emulator for AI agents](${b}/free-cloud-android-emulator-for-ai-agents.md): what an agent can do, example API calls, other options
- [Run Android Studio's emulator in GitHub Codespaces](${b}/android-emulator-in-github-codespaces.md): machine size, KVM, SDK packages, headless flags
- [Install and test an APK online](${b}/test-apk-online.md): run an APK in the browser with no phone
- [Android emulator for a low-RAM laptop](${b}/android-emulator-for-low-ram-laptop.md): options for 4 GB and 8 GB laptops
- [Android emulator without VT-x](${b}/android-emulator-without-vt-x.md): what to do without hardware virtualization
- [FAQ](${b}/faq.md): every question about cost, limits, GitHub permissions and agents
- [Self-host](${b}/self-host.md): run Emuly on your own machine with Docker
- [Free Android emulators online, compared](${b}/compare.md): Emuly vs Revyl, Ramus, Phonebox, Appetize, BrowserStack, Genymotion Cloud and others

## Optional

- [Full docs in one file](${b}/llms-full.txt)
- [Source code](${REPO_URL})
`;
}

const faqPage = (faqs: Faq[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

/** JSON-LD for /faq: every question, because the page shows every answer. */
export const faqJsonLd = () => faqPage(FAQS);

export function jsonLd(base: string) {
  const b = trim(base);
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: b,
      description: SITE_DESCRIPTION,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web, Android",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      sameAs: [REPO_URL],
    },
    // Structured data must match visible text, so list only the questions the landing page shows.
    faqPage(FAQS.slice(0, LANDING_FAQ_COUNT)),
  ];
}
