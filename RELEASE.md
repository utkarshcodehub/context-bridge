# Context Bridge v2 release notes

## Local candidate

V2 replaces v1's mandatory Groq setup, host permissions, page extractors and popup with an on-demand Chrome side panel. The build remains usable without Chrome's optional on-device AI. Insertion is manual after copy. Browser memory is opt-in at the project level and notes require review.

## Checks run on 29 December 2026

All 17 Node tests passed. The isolated Chromium test loaded the build, exercised first use and file import, saved and corrected a decision, reloaded the extension page and tested project isolation. It verified edited drafts, clipboard denial, v1 migration using synthetic data, backup restore and narrow dark mode.

The browser test opens the extension's panel page in an isolated profile. It simulates delivery from the worker and mocks clipboard writes, tab creation and model inference. Native toolbar and right-click gestures, actual destination sign-in, a physical user's clipboard, model downloads and real assistant responses remain manual checks.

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

- [ ] Check the original profile and a fresh install. Confirm a selected excerpt arrives in the correct Chrome window and review a long chat containing code.
- [ ] Complete one real interrupted project round trip. Check the answer respects the latest decision, protects the original draft and asks only for missing details.
- [ ] Verify optional summarization on supported hardware, including a declined download and an unsupported input.
- [ ] Confirm publisher identity and naming, make the privacy notice and support link available, review the signed package and prepare Store screenshots and disclosures. Submit only with publisher approval.

### Store draft

**Single purpose** — Prepare a reviewed project handoff from user-provided text for use with another AI assistant.

**Short description** — Carry your next question and saved project decisions between AI chats. Review the handoff before you share it.

**Reviewer path** — Open the side panel and click **Try an example**. Create a project, review the handoff and save one suggested decision. Switch to **Memory**, edit the decision and inspect its previous version. No credentials are needed for these steps.
