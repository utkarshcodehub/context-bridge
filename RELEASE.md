# Context Bridge v2.2.0 release notes

## Local candidate

The ZIP and unpacked build were verified locally. No listing has been submitted. Keep the unpacked installation in its existing folder and click Reload after updating.

Version 2.2 consolidates repeated handoffs, labels partial code and lets users review likely conflicts. A unique project suggestion is available in the preview. Project notes use local relevance ranking. Storage remains compatible with v2.1.1. No new permissions, runtime dependencies or remote inference services were added.

The compact Transfer panel shows the current assistant and a single **Preview chat** button. Paste, import and project options expand when needed. Help and privacy information are available from **?**.

**Preview chat** reads loaded messages once. **Copy context** copies the editable draft and leaves the user in the source tab. **Copy & open** also opens the chosen destination. Text is never auto-sent. The default path uses local rules and works without an API key or a final answer from the source.

## Checks run on 30 December 2026

All 34 Node tests and both Chromium suites passed. The [targeted continuation checks](docs/EVALUATION.md) passed 12 of 12 cases. The Node test suite covers chat routing, message boundaries, context selection and project memory. The isolated Chromium test loaded the build, exercised first use and file import, saved and corrected a decision, reloaded the extension page and tested project isolation. It verified edited drafts, clipboard denial, v1 migration using synthetic data, backup restore and narrow dark mode.

The current-chat test exercises Chrome scripting on intercepted synthetic pages for all three providers, including an interrupted Claude conversation. A separate replay fed each captured draft through simulated Claude, ChatGPT, Gemini and Claude pages, checking that a screen-reader requirement survived with a single final request. Its temporary extension copy has fixture host grants because headless Chromium cannot click the toolbar. The release manifest has no permanent host permissions. This does not verify real provider markup or toolbar permission delivery.

The panel test opens the extension's panel page in an isolated profile. It simulates delivery from the worker and mocks clipboard writes, tab creation and model inference. Native toolbar and right-click gestures, actual destination sign-in, a physical user's clipboard, model downloads and real assistant responses remain manual checks.

## Synthetic comparison

Six generated scenarios contained 12 expected phrases. Each score counts exact phrases present, with no grading of the assistant's answer.

| Method | Phrases present | Mentions of the obsolete decision |
| --- | ---: | ---: |
| V1 text selected before summarization | 9/12 | 1 |
| Last 2,000 characters | 9/12 | 1 |
| V2 one-time handoff | 11/12 | 1 |
| V2 with explicit project notes | 12/12 | 0 |

Run `npm run eval` to reproduce. The v1 baseline mirrors its 40-turn and 12,000-character preparation. The v2 examples use a 2,000-character target and receive saved notes for two scenarios. The test does not establish real-world retention, comparative model quality or task completion.

## Before public distribution

- [ ] Resolve provider permissions for the intended users and regions before distributing direct capture. The [OpenAI consumer terms](https://openai.com/policies/row-terms-of-use/) restrict programmatic extraction. [Anthropic's consumer terms](https://www.anthropic.com/legal/consumer-terms) restrict automated access with exceptions. [Google's terms](https://policies.google.com/terms?hl=en) address automated access contrary to machine-readable instructions. These are potential restrictions even for a toolbar action. The review did not establish permission for this implementation. Paste and file import do not require scripting the provider page.

- [ ] Check the original profile and a fresh install. Confirm a selected excerpt arrives in the correct Chrome window and review a long chat containing code.
- [ ] Complete one real interrupted project round trip. Check the answer respects the latest decision, protects the original draft and asks only for missing details.
- [ ] Verify optional summarization on supported hardware, including a declined download and an unsupported input.
- [ ] Confirm publisher identity and naming, make the privacy notice and support link available, review the signed package and complete Store disclosures. Submit only with publisher approval.

### Store draft

**Category** — Productivity

**Listing images** — [Preview](docs/screenshots/preview.png) and [manual transfer](docs/screenshots/transfer.png) show the real extension beside an illustrative chat. Both follow the [Chrome screenshot dimensions](https://developer.chrome.com/docs/webstore/images). Review them against the final distribution build.

**Data handling** — The extension handles website text and personal communications locally, including potentially sensitive text. No analytics, remote code or developer-hosted backend. Publish [the privacy notice](PRIVACY.md) at an accessible URL and complete the [Chrome Web Store disclosures](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq).

**Permissions** — The editor uses sidePanel. The right-click action uses contextMenus. Project data and migration use storage. Direct chat capture needs activeTab and scripting for one user-triggered read.

**Description** — Pick up a conversation in a different assistant. Review a short, editable draft, carry forward saved decisions, and copy when ready. Use a pasted transcript or import a text or Markdown file. Keep project notes in this Chrome profile and update them as plans change. No API key required. Only loaded text is available to direct capture. Always check for private details and missing context.

**Single purpose** — Prepare a reviewed project handoff from user-provided text for use with another AI assistant.

**Short description** — Carry your next question and saved project decisions between AI chats. Review the handoff before you share it.

**Reviewer path** — Open the side panel and click **Try example**. Choose the back arrow, expand **Next step & notes**, create a project, click **Preview text** and save one suggested decision. Switch to **Projects**, edit the decision and inspect its previous version. No credentials are needed for these steps.
