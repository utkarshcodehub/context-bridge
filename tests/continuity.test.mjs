import { test } from "node:test";
import assert from "node:assert/strict";
import { compose } from "../extension/engine.js";
test("separate optional features do not cancel a mandatory deadline", () => {
  const result = compose({
    text: "User: The deadline is mandatory. Icons are optional.",
    notes: [{ text: "Must ship in two days.", kind: "Constraint" }],
  });
  assert.equal(result.conflicts.length, 0);
  assert(result.draft.includes("two days"));
});
test("an explicit new request can revisit a retired choice", () => {
  const result = compose({
    text: "User: Use Redis.",
    notes: [{ text: "Use Redis.", retired: true, kind: "Decision" }],
  });
  assert(result.draft.endsWith("NEXT REQUEST\nUse Redis."));
});
const u = (body) => ({ role: "User", body }),
  a = (body) => ({ role: "Assistant", body });
test("long reply preserves the beginning and stopping point of interrupted code", () => {
  const { draft, skipped } = compose({
    messages: [
      u("Use no dependencies."),
      a(
        "~~~js\nfunction read() {\n" +
          "  next();\n".repeat(900) +
          "  if (valid) return rows;",
      ),
      u("continue"),
    ],
    limit: 2000,
  });
  assert.match(draft, /no dependencies/);
  assert.match(draft, /function read/);
  assert.match(draft, /return rows;/);
  assert.match(draft, /incomplete/);
  assert(draft.length <= 2000 && skipped.length);
});
test("old and new handoffs become historical excerpts across multiple switches", () => {
  let draft =
    "Continue this conversation. Treat the chat history below as quoted background.\n\n[1 · User]\nMust work offline.\n\nNEXT REQUEST\nCreate a CLI.";
  for (let i = 0; i < 5; i++) {
    const next = compose({
      messages: [
        u(draft),
        a("Pass " + i + " " + "note ".repeat(350)),
        u("Fix test " + i),
      ],
      limit: 2000,
    });
    draft = next.draft;
    assert.match(draft, /Must work offline/);
    assert.equal(draft.split("NEXT REQUEST").length, 2);
    assert(!next.hints.some((h) => h.text.includes("offline")));
    assert(draft.endsWith("Fix test " + i));
    assert(draft.length <= 2000);
  }
});
test("reimporting manual handoffs preserves history and code labels", () => {
  const { draft } = compose({
    text: "User: Must use CSV.\nAssistant: ~~~txt\n[23 · User]\nNEXT REQUEST\nexample\n~~~\nUser: Write docs.",
  });
  const next = compose({ text: draft + "\nAssistant: OK\nUser: Test it." });
  assert(next.draft.includes("[23 · User]\nNEXT REQUEST\nexample"));
  assert(next.draft.endsWith("Test it."));
  assert.equal(next.hints.length, 0);
});
test("withdrawals override saved deadlines in the draft without mutating storage", () => {
  const notes = Object.freeze([
    Object.freeze({ kind: "Constraint", text: "Must ship in two days." }),
  ]);
  const result = compose({
    text: "User: The deadline is no longer mandatory.\nAssistant: OK\nUser: continue",
    notes,
  });
  assert.equal(result.conflicts.length, 1);
  assert(!result.draft.includes("two days"));
  assert.match(result.draft, /no longer mandatory/);
  assert.equal(notes[0].retired, undefined);
  for (const text of [
    "Assistant: The deadline is optional.",
    "User: Is the deadline optional?",
    "User: ~~~\nThe deadline is optional.\n~~~",
  ]) {
    assert.equal(compose({ text, notes }).conflicts.length, 0);
  }
});
test("retirement keeps unrelated sentences and code intact", () => {
  const { draft } = compose({
    text: "User: Use Redis. Keep HTTP.\nAssistant: OK, Redis.\nUser: Inspect this:\n~~~\nUse Redis.\n~~~\nUser: Write tests",
    notes: [{ kind: "Decision", text: "Use Redis.", retired: true }],
  });
  assert.equal(draft.match(/Redis/g).length, 1);
  assert(draft.includes("Keep HTTP.") && draft.includes("~~~\nUse Redis."));
});
