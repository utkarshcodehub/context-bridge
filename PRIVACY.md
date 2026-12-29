# Context Bridge 2.2.0 privacy and data controls

This document describes the local Chrome extension in this repository.

## What the extension uses

When you choose **Preview chat**, Context Bridge reads the loaded user and assistant message elements of the active Claude, ChatGPT or Gemini page once. The panel checks the active tab’s address to label the action and prevent a tab switch from mixing conversations. It does not retain this address or fetch other conversations. Opening the panel alone does not read messages. The extension does not auto-scroll, call provider APIs, listen for new chat messages, read your clipboard in the background or request account credentials.

You can instead select text through the right-click menu, paste it, type a request or import a local file. Review the draft before copying. It may include sensitive content and quotations.

Before you select a project, the panel can compare input with project names, repository references and active notes locally to show a suggestion. Accepting a suggestion includes relevant notes in the editable draft. Suggestions and detected corrections do not change saved memory unless you approve a save. An approved source label can include the assistant name and message numbers. The label is editable and is not a link to the original conversation.

The extension does not send conversations to its developer, telemetry services or a hosted AI API. Optional Chrome summarization processes the selected excerpts on device. Chrome can download the supported model when you choose to use it.

## What stays on the device

- Temporary input and drafts stay in the panel's memory. Close it or start another handoff to clear the working text. A selected excerpt may wait briefly in the extension worker for the panel to open.
- Project names, approved note text, source labels, dates, pins and decision versions are kept in local Chrome extension storage until you remove them. The extension does not add its own encryption or sync them across devices.
- A profile upgraded from v1 may already contain raw turns, source URLs, summaries and an old API key. The extension can import selected summary items into a new project. It does not use the key. **Projects → Clear v1 data** removes those old records, including the key. Until you do this, old copies remain locally.
- **Forget** removes an individual note version. **Delete project** removes the project's records and revisions. **Retire** preserves a historical copy. Re-entering the same text later can suggest it again.
- Exported JSON contains active notes and source labels in plain text. Protect or delete these files separately. Removing the extension or clearing the profile can erase local projects. Export a backup first if you want to keep them.

## Sharing and permissions

**Copy context** replaces the system clipboard. **Copy & open** also opens the selected provider's website without putting the draft in its URL. Pasting makes that text available to the destination under its own policies. Removing local notes cannot remove clipboard history, backups or another provider's copies.

The activeTab and scripting permissions allow a temporary, user-initiated read in the current tab. There are no persistent host permissions or automatically running content scripts. The sidePanel permission provides the editor. The contextMenus permission supports sending an explicit selection. The storage permission persists approved projects and supports legacy imports.

For questions use the [repository issue tracker](https://github.com/utkarshcodehub/context-bridge/issues). Do not include transcripts, keys, backups or personal details in a public issue.
