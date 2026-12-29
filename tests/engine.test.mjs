import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compose,
  parse,
  candidates,
  rank,
  redact,
} from "../extension/engine.js";

test("keeps an early requirement past the v1 input window", () => {
  const text = [
    "User: The demo must work offline.",
    ...Array.from(
      { length: 60 },
      (_, i) => "Assistant: " + i + " " + "filler ".repeat(50),
    ),
    "User: Write the first test.",
  ].join("\n");
  assert(
    !parse(text)
      .slice(-40)
      .some((x) => x.body.includes("offline")),
  );
  const result = compose({ text, limit: 2000 });
  assert.match(result.draft, /must work offline/);
  assert.match(result.draft, /NEXT REQUEST\nWrite the first test\.$/);
  assert(result.draft.length <= 2000);
  assert(result.skipped.length > 0);
});
test("latest unlabelled material survives long paste", () => {
  const { draft } = compose({
    text: "Intro. " + "context ".repeat(3000) + "Fix the README.",
    limit: 2000,
  });
  assert.match(draft, /Fix the README/);
  assert(draft.length <= 2000);
});
test("preserves code and role-like strings inside fenced code", () => {
  const code = [
    "```txt",
    "User: do not use this",
    "Assistant: sample",
    "```",
  ].join("\n");
  const text = "You said:\n" + code + "\nChatGPT said:\nDone.";
  assert.equal(parse(text).length, 2);
  assert(compose({ text }).draft.includes(code));
  assert.deepEqual(candidates(parse(text)), []);
});
test("suggestions ignore AI proposals, questions, quotes and duplicates", () => {
  const text =
    "Assistant: Use PostgreSQL.\nUser: Use Redis?\n> We chose Mongo.\nWe chose SQLite.\nWe chose SQLite.";
  assert.deepEqual(
    candidates(parse(text)).map((n) => n.text),
    ["We chose SQLite."],
  );
});
test("retired memories cannot enter the active draft", () => {
  const notes = [
    { id: "a", kind: "Decision", text: "Choose Postgres", retired: true },
    { id: "b", kind: "Decision", text: "Keep SQLite" },
  ];
  const { draft, used } = compose({
    text: "",
    request: "Make a schema test",
    notes,
  });
  assert.equal(used, 1);
  assert.match(draft, /Keep SQLite/);
  assert.doesNotMatch(draft, /Postgres/);
});
test("pin and lexical ranking", () => {
  const notes = ["unrelated", "offline demo", "critical"].map((text, i) => ({
    id: i,
    at: i,
    text,
    pinned: i === 2,
  }));
  assert.deepEqual(
    rank(notes, "offline").map((n) => n.id),
    [2, 1, 0],
  );
});
test("redacts common credential shapes", () => {
  assert.equal(
    redact("API_KEY=placeholder123\nAuthorization: Bearer example"),
    "API_KEY=[redacted]\nAuthorization: [redacted]",
  );
});
test("oversize request is preserved and flagged", () => {
  const { draft, skipped } = compose({
    text: "User: " + "x".repeat(3100),
    limit: 2000,
  });
  assert(draft.includes("x".repeat(3100)));
  assert.match(skipped.join(), /exceeds/);
});
test("oversize code has a labelled partial excerpt and a warning", () => {
  const text = "```js\n" + "abc ".repeat(3000) + "\n```";
  assert.match(
    compose({ text, limit: 2000 }).skipped.join(),
    /Partial excerpt/,
  );
});
test("user task has priority over latest quoted request", () => {
  const { draft } = compose({
    text: "User: Discard this plan",
    request: "Review the plan",
  });
  assert(draft.endsWith("NEXT REQUEST\nReview the plan"));
});
