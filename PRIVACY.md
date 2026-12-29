# Context Bridge 2.0 privacy and data controls

This document describes the local Chrome extension in this repository.

## What the extension uses

Context Bridge prepares an editable handoff from text you select, paste, import or type. It receives selected text only when you invoke the context-menu action. It does not scrape chat pages, monitor browsing, read your clipboard in the background or request access to your accounts.

The extension does not send conversations to its developer, telemetry services or a hosted AI API. Optional Chrome summarization processes the selected excerpts on device. Chrome can download the supported model when you choose to use it.

## What stays on the device

- Temporary input and drafts stay in the panel's memory. Close it or start another handoff to clear the working text. A selected excerpt may wait briefly in the extension worker for the panel to open.
- Project names, approved note text, source labels, dates, pins and decision versions are kept in local Chrome extension storage until you remove them. The extension does not add its own encryption or sync them across devices.
- A profile upgraded from v1 may already contain raw turns, source URLs, summaries and an old API key. The extension can import selected summary items into a new project. It does not use the key. **Memory → Clear v1 data** removes those old records, including the key. Until you do this, old copies remain locally.
- **Forget** removes an individual note version. **Delete project** removes the project's records and revisions. **Retire** preserves a historical copy. Re-entering the same text later can suggest it again.
- Exported JSON contains active notes and source labels in plain text. Protect or delete these files separately.

## Sharing and permissions

**Copy** replaces the system clipboard. **Copy & open** also opens the selected provider's website without putting the draft in its URL. Pasting makes that text available to the destination under its own policies. Removing local notes cannot remove clipboard history, backups or another provider's copies.

The sidePanel permission provides the editor. The contextMenus permission supports sending an explicit selection. The storage permission persists approved projects and supports legacy imports.

For questions use the [repository issue tracker](https://github.com/utkarshcodehub/context-bridge/issues). Do not include transcripts, keys, backups or personal details in a public issue.
