# Context Bridge

A Chrome side panel for continuing an interrupted AI conversation in another tool. Choose what travels, keep decisions for the next switch and review the exact text before sharing. No Context Bridge account, hosted backend or API key.

## Run the extension

**Upgrading an existing unpacked v1 install**

If Chrome originally loaded the repository's `.output/chrome-mv3` folder, open `chrome://extensions` and click **Reload** on that same Context Bridge card. Reopen any old chat tabs that still have the previous content scripts. Avoid uninstalling first because the old local data can be lost. The original source remains on the v1 branch.

**New installation**

Use desktop Chrome 116 or newer. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select `.output/chrome-mv3` after building. Alternatively extract the release ZIP to a stable folder and select the folder containing manifest.json. Keep using the same path for future updates.

Click the pinned toolbar icon, or use **Alt+Shift+B** if available. You can change the shortcut at `chrome://extensions/shortcuts`.

## First handoff

1. Click **Try an example**, paste selected messages, import a UTF-8 text or Markdown file up to 1 MB, or highlight text on a webpage and right-click **Send selection to Context Bridge**. Paste directly to preserve formatting if the selection loses line breaks.
2. Add the unanswered question under **Next request** if it is missing. Choose **Just this once** for temporary use. To keep project notes, create or select a project. A unique project name or known GitHub repository in the text can prompt a suggestion.
3. Click **Review handoff**. Check omissions, current notes and private details. Edit the draft or change its length. On compatible devices Chrome can optionally summarize the selected excerpts locally in English. This may require a large browser-managed model download.
4. Select ChatGPT, Claude or Gemini and click **Copy & open**. Paste into the new conversation, review and send it yourself. For other tools choose **Copy only**. If clipboard writing fails, copy the selected text with the keyboard.

## Project memory

- Review the suggested decisions, goals, constraints and progress. Saving is explicit. Use **Replaces** when a new decision changes the previous one. Retired versions stay in history and can be restored. Verify the project before including private information.
- In **Memory**, search, pin, edit, retire or forget individual notes. Open **Included project notes** in the handoff to inspect the labels and dates of the saved notes used. These are user-editable references.
- **Export notes** creates an unencrypted JSON backup of active notes. Use **Import project backup** to review and restore into a new project. This does not include full chats, previous revisions or keys.
- Same-profile upgrades can show **Review summaries** in **Memory**. Choose a v1 summary, select the items to keep and import. Verify the new project before using **Clear v1 data**, which permanently removes all v1 records and the saved Groq key. Import does not remove the originals. A separate extension ID or browser profile cannot access the old storage.

## Development

The extension uses plain JavaScript modules, HTML and CSS. Production needs no npm runtime packages. For development use Node 22+ and npm. Run from the repository root.

```sh
npm ci
npm run browser:install
npm run check
```

- `npm run build` creates the unpacked directory and `dist/Context-Bridge-2.0.0.zip`. The build checks that the ZIP round-trips each runtime file and preserves a legacy 0.x unpacked build before replacing it.
- `npm test` runs the rule, memory, migration and summary tests. `npm run test:browser` uses an isolated Chromium profile with the unpacked build. Use `npm run eval` for the offline comparison. Browser test screenshots stay in `.test-output/`.
- `extension/worker.js` receives explicit selections. `panel.js` coordinates the editor, per-project storage and browser actions. `engine.js` selects relevant excerpts and preserves the request. `memory.js` manages revisions and imports. `ai.js` wraps Chrome's optional summarizer.
- `npm run format` formats source and tests. Committed icons can optionally be regenerated with Python and Pillow using `python scripts/icons.py`.

## Limits

The default engine recognizes common English speaker labels and patterns and prioritizes selected evidence using lexical overlap, recency and explicit notes. It cannot recover unseen messages, attachments or missing files. It can miss implicit decisions or fail to notice changes in paraphrased text. Review potential conflicts and secret masking before copying. Character budgets are approximate and preserve an oversized final request with a warning. Some selected text can be unlabelled.

See [privacy and data controls](PRIVACY.md) and [verification and release notes](RELEASE.md).
