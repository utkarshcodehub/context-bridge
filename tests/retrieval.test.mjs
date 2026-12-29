import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compose,
  matchProject,
  candidates,
  parse,
} from "../extension/engine.js";
const note = (text, kind = "Decision") => ({ text, kind });
test("only an adjacent, unambiguous option list can suggest a decision", () => {
  const examples = [
    "Assistant: A. Local\nB. Hosted\nUser: I choose B.",
    "Assistant: 1) Local\n2) Hosted\nUser: Go with the second option.",
  ];
  for (const text of examples) {
    const [hint] = candidates(parse(text));
    assert.equal(hint.from, 1);
    assert.equal(hint.turn, 2);
    assert.match(hint.text, /Hosted/);
  }
  for (const text of [
    "User: I choose B.",
    "Assistant: B. Hosted\nUser: I choose B.",
    "Assistant: A. One\nB. Two\nA. Three\nUser: I choose B.",
    "Assistant: A. One\nB. Two\nUser: I choose B?",
  ]) {
    assert.deepEqual(candidates(parse(text)), []);
  }
});
test("a current project can have zero relevant optional notes", () => {
  const { used, draft, filtered } = compose({
    text: "User: Document authentication.",
    notes: [note("Use SQLite."), note("Use compact menus.")],
  });
  assert.equal(used, 0);
  assert.equal(filtered, 2);
  assert.doesNotMatch(draft, /SQLite|menus/);
});
test("pinned and required notes survive topic filtering", () => {
  const { draft } = compose({
    text: "User: Rewrite the schema.",
    notes: [
      note("Keep SQLite"),
      note("Use dark colors."),
      { ...note("Keep icons"), pinned: true },
      note("Must stay offline.", "Constraint"),
    ],
  });
  assert.match(draft, /SQLite/);
  assert.match(draft, /offline/);
  assert.match(draft, /icons/);
  assert.doesNotMatch(draft, /colors/);
});
test("explicit switch excludes conflicting notes until user review", () => {
  const { conflicts, draft } = compose({
    text: "User: Use Redis.\nUser: Switch from Redis to KeyDB.\nUser: continue",
    notes: [note("Use Redis.")],
  });
  assert.equal(conflicts.length, 1);
  assert(!draft.includes("Current decision · Use Redis."));
  assert.match(draft, /Switch from Redis to KeyDB/);
});
test("only active distinctive evidence suggests a project", () => {
  const atlas = {
    name: "Atlas",
    notes: [
      note("Northwind inventory importer"),
      { ...note("Legacy billing processor"), retired: true },
    ],
  };
  const other = { name: "Tide", notes: [note("Northwind inventory exporter")] };
  assert(!matchProject([atlas, other], "northwind inventory importer"));
  assert(!matchProject([atlas], "Legacy billing processor"));
  assert(!matchProject([atlas], "Atlases"));
  assert.equal(matchProject([atlas], "Atlas: Fix it").project, atlas);
});
