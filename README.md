# Context Bridge 2.2

A Chrome side panel for continuing an interrupted AI conversation in another tool. Choose what travels, keep decisions for the next switch and review the exact text before sharing. No Context Bridge account, hosted backend or API key.

![Context Bridge preparing an editable handoff from the built-in example](docs/screenshots/preview.png)

If the first assistant stops mid-task, **Preview chat → Copy context** works without another response from it. The new assistant receives the draft only when you paste it. [See the manual input flow in dark mode](docs/screenshots/transfer.png).

## How it works

1. Capture the loaded messages on demand, paste text or import a file.
2. Recognize previous handoffs and separate earlier quoted requests from the latest request. Keep the start and stopping point of oversized code where possible. The preview flags omissions.
3. Offer one likely project. You decide whether to include it. A project name, repository or distinctive terms in a saved note can trigger a suggestion.
4. Prioritize the latest exchange and early requirements. Rank notes locally using BM25 and a few topic groups. Give pins and constraints priority. Review potential changes before updating saved memory.

[Engineering notes and reproducible results](docs/EVALUATION.md) · [Privacy](PRIVACY.md) · [Release status](RELEASE.md)

## Run the extension

**Upgrading an existing unpacked install**

If Chrome originally loaded the repository's `.output/chrome-mv3` folder, open `chrome://extensions` and click **Reload** on that same Context Bridge card. Reopen any old chat tabs that still have the previous content scripts. Avoid uninstalling first because the old local data can be lost. The original v1 source is preserved in Git. For installs loaded from an extracted ZIP, update the contents of that same folder before reloading.

**New installation**

Use desktop Chrome 116 or newer. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select `.output/chrome-mv3` after building. Alternatively extract the release ZIP to a stable folder and select the folder containing manifest.json. Keep using the same path for future updates.

Click the pinned toolbar icon, or use **Alt+Shift+B** if available. You can change the shortcut at `chrome://extensions/shortcuts`.

## Move a chat after you hit a limit

1. Stay on the conversation. Click the **Context Bridge** toolbar icon on the Claude, ChatGPT or Gemini tab.
2. Click **Preview chat**. Check the message count and editable draft. The extension reads the messages currently rendered in the tab without asking the original assistant to respond.
3. Click **Copy context** to stay on the source page, or choose a destination and click **Copy & open** to open it in a new tab. Paste the draft with Ctrl+V or ⌘V and send when ready.

If you switched tabs with the panel open, click the toolbar icon on the new tab to grant access there. If messages are missing, load them in the original chat and try again. For a different site, use **Paste or import**, or select text and right-click **Send selection to Context Bridge**. UTF-8 .txt and .md files up to 1 MB are supported.

**Next step & notes** lets you specify the unfinished request and include saved decisions before reading a chat. Use the back arrow to change the source. After a manual edit, choose **Preview text**. **Try example** only shows a sample draft.

The preview highlights skipped text and lets you increase the length. Check for sensitive details before copying. Chrome can optionally summarize the selected excerpts locally in English on compatible devices, which can require a large browser-managed download.

## Project memory

If a saved note conflicts with a recognized correction, the preview omits it and offers **Review change**. Cancel to leave the saved version intact. Confirm a replacement to keep the old version in history. Recheck the draft after changing memory.

- Review the suggested decisions, goals, constraints and progress. Saving is explicit. Use **Replaces** when a new decision changes the previous one. Retired versions stay in history and can be restored. Verify the project before including private information.
- In **Projects**, search, pin, edit, retire or forget individual notes. Open **Included project notes** in the handoff to inspect the labels and dates of the saved notes used. These are user-editable references.
- **Export notes** creates an unencrypted JSON backup of active notes. Use **Import project backup** to review and restore into a new project. This does not include full chats, previous revisions or keys.
- Same-profile upgrades can show **Review summaries** in **Projects**. Choose a v1 summary, select the items to keep and import. Verify the new project before using **Clear v1 data**, which permanently removes all v1 records and the saved Groq key. Import does not remove the originals. A separate extension ID or browser profile cannot access the old storage.

## Development

The extension uses plain JavaScript modules, HTML and CSS. Production needs no npm runtime packages. For development use Node 22+ and npm. Run from the repository root.

```sh
npm ci
npm run browser:install
npm run check
```

- `npm run build` creates the unpacked directory and `dist/Context-Bridge-2.2.0.zip`. The build checks that the ZIP round-trips each runtime file and preserves a legacy 0.x unpacked build before replacing it.
- `npm test` runs the rule, memory, migration and summary tests. `npm run test:browser` uses an isolated Chromium profile with the unpacked build. Use `npm run eval` for the offline comparison. Browser test screenshots stay in `.test-output/`.
- `npm run screenshots` renders two 1280 × 800 screenshots using the example transcript and an isolated local build.
- `extension/worker.js` opens the panel and receives explicit selections. `capture.js` reads loaded messages on demand. `quick.js` manages current-tab actions and copy feedback. `panel.js` coordinates the editor, per-project storage and browser actions. `continuity.js` unwraps old drafts and checks corrections. `retrieval.js` ranks notes and matches projects. `engine.js` selects relevant excerpts and preserves the request. `memory.js` manages revisions and imports. `ai.js` wraps Chrome's optional summarizer.
- `npm run format` formats source and tests. Committed icons can optionally be regenerated with Python and Pillow using `python scripts/icons.py`.

## Limits

The default engine recognizes common English speaker labels and patterns and prioritizes selected evidence using lexical overlap, recency and explicit notes. It cannot recover unseen messages, attachments or missing files. It can miss implicit decisions or fail to notice changes in paraphrased text. Review potential conflicts and secret masking before copying. Character budgets are approximate and preserve an oversized final request with a warning. Some selected text can be unlabelled.

See [privacy and data controls](PRIVACY.md) and [verification and release notes](RELEASE.md).
