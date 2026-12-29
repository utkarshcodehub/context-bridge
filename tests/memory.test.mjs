import test from "node:test";
import assert from "node:assert/strict";
import {
  legacyOptions,
  importProject,
  projectBackup,
  readBackup,
  revision,
  restore,
} from "../extension/memory.js";
import { matchProject, compose } from "../extension/engine.js";
import { capability, localSummary } from "../extension/ai.js";

test("v1 allow-list excludes credentials, assistant text, URLs and transcripts", () => {
  const old = {
    test: {
      label: "Demo",
      pageUrl: "private URL",
      sourcePlatform: "Claude",
      rawTurns: [{ content: "raw turn" }],
      summary: {
        topic: "Demo",
        userGoal: "Finish",
        decisions: ["Use SQLite", "Use SQLite"],
        lastAssistantOutput: "private answer",
        keyFacts: ["Offline"],
        openQuestions: ["Schema?"],
      },
    },
  };
  const [choice] = legacyOptions(old);
  assert.deepEqual(
    choice.notes.map((n) => n.text),
    ["Finish", "Use SQLite", "Offline", "Schema?"],
  );
  assert.doesNotMatch(JSON.stringify(choice), /private|raw turn/);
  assert.deepEqual(legacyOptions({ broken: {}, empty: { summary: {} } }), []);
});
test("three revisions and a restore leave one current decision", () => {
  const p = importProject("Demo", []);
  const add = (text, prior) =>
    revision(p, { kind: "Decision", text, origin: "User" }, prior);
  add("Use A");
  add("Use B", p.notes[0].id);
  add("Use C", p.notes[0].id);
  assert.throws(() => add("Use C"), /Already/);
  restore(p, p.notes[2]);
  assert.deepEqual(
    p.notes.filter((n) => !n.retired).map((n) => n.text),
    ["Use A"],
  );
  const draft = compose({
    notes: p.notes,
    text: "User: Use B\nAssistant: OK\nUser: Continue",
  }).draft;
  assert.match(draft, /Use A/);
  assert.doesNotMatch(draft, /Use B|Use C/);
});
test("backups restore as independent projects and ignore extra properties", () => {
  const p = importProject("First", [
    { text: "Use A", kind: "Note", origin: "Manual", pinned: true },
  ]);
  revision(
    p,
    { text: "Use B", kind: "Decision", origin: "Manual" },
    p.notes[0].id,
  );
  const blob = projectBackup(p);
  assert.doesNotMatch(blob, /Use A/);
  const data = readBackup(blob);
  const copy = importProject(data.name, data.notes);
  assert.notEqual(copy.id, p.id);
  assert.notEqual(copy.notes[0].id, p.notes[0].id);
  assert.equal(copy.notes[0].pinned, true);
  assert.throws(() =>
    readBackup(
      '{"format":"context-bridge/2","name":"unsafe","notes":[{"kind":"raw","text":"oops"}]}',
    ),
  );
});
test("only offers a unique project match, including a saved repository reference", () => {
  const projects = [
    { name: "Folio", notes: [{ text: "Repo github.com/me/profile" }] },
    { name: "Bridge", notes: [] },
  ];
  assert.equal(matchProject(projects, "Folio and Bridge"), null);
  assert.equal(
    matchProject(projects, "Check github.com/me/profile").project.name,
    "Folio",
  );
  assert.equal(matchProject(projects, "Use React"), null);
});
test("masked notes and limited budget", () => {
  const draft = compose({
    notes: [{ id: "a", text: "token=example", kind: "Note", pinned: true }],
    text: "User: Can we deploy?",
  });
  assert.doesNotMatch(draft.draft, /example/);
  assert.match(draft.draft, /redacted/);
  const long = compose({
    text: "Assistant: " + "x".repeat(12000) + "last line",
  });
  assert(long.draft.length <= 6000 && long.draft.includes("last line"));
  assert(long.skipped.length);
});
test("local summary is optional and preserves project notes and exact request", async () => {
  const input = compose({
    text: "User: Plan\nAssistant: Try SQLite\nUser: Test it!",
    notes: [{ text: "Offline", kind: "Constraint" }],
  });
  let closed = false;
  const api = {
    availability: async () => "available",
    create: async () => ({
      summarize: async (s) => {
        assert.doesNotMatch(s, /Test it!|Offline/);
        return "Summary";
      },
      destroy() {
        closed = true;
      },
    }),
  };
  assert.equal(await capability(api), "available");
  assert.equal(await capability({}), "unavailable");
  const result = await localSummary(
    input,
    new AbortController().signal,
    () => {},
    api,
  );
  assert(result.endsWith("NEXT REQUEST\nTest it!"));
  assert.match(result, /Offline/);
  assert(closed);
});
test("failed on-device summary frees its session", async () => {
  let released = false;
  const api = {
    create: async () => ({
      summarize: async () => {
        throw Error("quota");
      },
      destroy() {
        released = true;
      },
    }),
  };
  await assert.rejects(
    localSummary({ excerpts: ["sample"] }, undefined, () => {}, api),
    /quota/,
  );
  assert(released);
});
