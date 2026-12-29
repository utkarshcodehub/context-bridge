# Continuing an interrupted conversation

Context Bridge 2.2.0 runs locally. The comparison below measures the draft, before any receiving model responds.

## Targeted regression checks

The check definitions were written against version 2.1.1 before changing the engine. The cases deliberately focus on previously observed failures. The three transfer checks use successive steps of the same sequence.

| Behavior | 2.1.1 | After Phase 1 | 2.2.0 |
| --- | ---: | ---: | ---: |
| Code opening and resume point survive truncation | 0/1 | 1/1 | 1/1 |
| Three successive transfers preserve a rule and a single final request | 0/3 | 3/3 | 3/3 |
| Withdrawn deadline and retired database choice | 0/2 | 2/2 | 2/2 |
| Irrelevant note flood and rule in an oversized message | 0/2 | 1/2 | 2/2 |
| Unambiguous selection from a numbered list | 0/1 | 0/1 | 1/1 |
| Distinctive terms, substrings and ambiguous project names | 1/3 | 1/3 | 3/3 |
| **Total** | **1/12** | **8/12** | **12/12** |

Run `npm run eval` to run both [the original phrase comparison](../tests/evaluate.mjs) and [the stricter scenarios](../tests/continuation.mjs). The historical engines were commits `3a99e36` and `eee0db3`. To reproduce a historical result, use a separate checkout of that commit with the same continuation test file at tests/continuation.mjs and run `node tests/continuation.mjs`. There are no provider requests in either evaluation.

## Design decisions

- **History.** Recognize the standard v2.1 and v2.2 headers. Read labelled turns once and ignore marker lines in fenced code. Earlier requests become quoted history. Imported history cannot by itself propose a new saved correction.
- **Corrections.** Check user statements for explicit switches, withdrawn deadlines and relaxed offline requirements. Retired sentences can be removed from longer messages. Changes to persistent notes require approval. The rules do not infer every paraphrase.
- **Retrieval.** Project matching requires a unique direct match or three distinctive terms from one active note. Within a selected project, BM25 uses k1 = 1.2 and b = 0.75. A few topic groups weakly link vocabulary such as SQLite and schema. Recency breaks ties. Pins and constraints remain eligible without lexical overlap. A notes-only preview can include all active notes.
- **Budget.** Reserve the final request first. When space is tight the highest-ranked exchange can use about 55% of the remainder to leave space for earlier constraints. Source trimming is disclosed. The character targets are 2,000, 6,000 and 16,000. A long final request may exceed them.
- **Local execution.** No embedding downloads or API keys are required. Optional browser summarization sees selected excerpts and preserves the separate saved notes and final request. It cannot recover text the selector left out.

## What remains uncertain

A repeated-transfer test in Chromium uses intercepted pages and simulated clipboard and destination calls. Live provider markup, toolbar grants, attachments, off-page history and real assistant responses remain unverified. Passing the targeted checks gives no estimate of general accuracy. The original phrase benchmark compares pre-summary v1 input and provides saved notes for two scenarios.

For a live pilot, compare manual copying with Context Bridge on the same interrupted task in fresh chats. Record only elapsed time, missed decisions, unwanted disclosures, follow-up questions and whether the next step was completed. Try one long coding conversation and a decision reversal across three switches. Use consented test data and avoid collecting participants' transcripts.
