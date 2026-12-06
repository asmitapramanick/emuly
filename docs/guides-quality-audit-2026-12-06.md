# Guides quality audit (6 Dec 2026)

8 Sonnet subagents read each FAQ guide and its source. Scores are 1 to 10.

## Problems on every page

1. No first-hand proof: no measured times, no real errors, no screenshots.
2. No named author. The schema author is `Organization Emuly`. The date is only "November 2026".
3. One template for all pages: facts badges, TOC, table, "Start a free phone". Six pages have the date Nov 29.
4. No "When Emuly is the wrong pick" section.
5. Competitor numbers have no source link and no checked date.
6. No visible FAQ and no `FAQPage` schema (except Genymotion pages). `/compare` has `COMPARE_FAQS` but shows it only in `/compare.md`.
7. One CTA, at the end.
8. Flat sentence rhythm.

## Order of work (worst first)

| # | Page | Source | Score | Main fixes |
|---|---|---|---|---|
| 1 | `/self-host` | `app/(marketing)/self-host`, `docs/SELF-HOST.md` | 3 | Stub of ~40 words. Show the commands, requirements, limits (loopback only, no login), troubleshooting, `doctor`. Check `node:26` image and `up` vs `up -d` |
| 2 | `/free-cloud-android-emulator-for-ai-agents` | `lib/articles/ai-agents.ts` | 4 | Wrong idle claim ("GitHub stops after 30 min or 4 h"; Emuly's `idle_timeout_min` is 1 to 1440). Add a real timed agent run, unsourced competitor rows (Ramus, Phonebox, TestingBot) |
| 3 | `/test-apk-online` | `lib/articles/test-apk-online.ts` | 4 | Show the "Drop an APK here" path first. Real `adb install` and `INSTALL_FAILED_*` errors. Check the ApkOnline claim. Name real security controls |
| 4 | `/android-emulator-without-vt-x` | `lib/articles/without-vt-x.ts` | 4 | Verify the ARM-image claim. Add HAXM / WHPX / Hyper-V conflict section. Real error text |
| 5 | `/android-emulator-for-low-ram-laptop` | `lib/articles/low-ram-laptop.ts` | 5 | Use the `phone/scripts/boot.sh` measurement (4 app kills vs 0). Name alternatives |
| 6 | `/run-android-emulator-in-the-cloud-free` | `lib/articles/cloud-free.ts` | 5 | Same wrong idle claim. Lead with "is it free, what is the catch" |
| 7 | `/android-emulator-in-github-codespaces` | `lib/articles/codespaces.ts` | 5 | Use the 2-core vs 4-core measurement in `lib/github/github.ts`. Exact `gh codespace ports forward` and `scrcpy` commands. Title says Android Studio, steps do not |
| 8 | `/compare` | `app/(marketing)/compare` | 5 | Show the FAQ. Re-check Appetize, BrowserStack, Genymotion numbers with source links. Link each row to its `/vs` page |

## Shared fix (do once, before the pages)

- Author byline and box: codewarnab, photo, GitHub link, "Tested on <date>, <machine>". `Person` in the schema, `datePublished`, `dateModified`.
- A "When to pick something else" block.
- A FAQ block with `FAQPage` schema in the article template.
- A CTA after the first main section.
- A source link and checked date for each competitor number.

## Data you must collect yourself

Real numbers make the pages human. Measure once and reuse:

- Cold boot time and warm start time of an Emuly phone.
- Core-hours used per hour of phone time.
- Screenshots: phone in a browser tab, APK drop box, dashboard.
- Real error text: no-VT-x emulator error, a 2-core codespace boot.
