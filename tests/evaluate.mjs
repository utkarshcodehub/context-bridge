// Input-selection benchmark only. It does not invoke a live assistant.
import { parse, compose } from "../extension/engine.js";

function v1(turns) {
  const kept = [];
  let size = 0;
  for (const turn of turns.slice(-40).reverse()) {
    if (size + turn.body.length > 12000 && kept.length) break;
    kept.unshift(turn.body);
    size += turn.body.length;
  }
  return kept.join("\n");
}
const filler = Array.from(
  { length: 46 },
  (_, i) => "Assistant: Output " + i + " " + "build step ".repeat(24),
).join("\n");
const cases = [
  [
    "early rule",
    "User: This must run offline.\n" + filler + "\nUser: Write the first test.",
    ["must run offline", "Write the first test."],
    [],
  ],
  [
    "reversal",
    "User: Use PostgreSQL.\nAssistant: OK\nUser: Use SQLite.\nUser: Show the schema.",
    ["Use SQLite.", "Show the schema."],
    ["Use PostgreSQL."],
    [
      { kind: "Decision", text: "Use PostgreSQL.", retired: true },
      { kind: "Decision", text: "Use SQLite." },
    ],
  ],
  [
    "old error",
    "User: Failing with E_DB_LOCKED\n" +
      filler +
      "\nUser: Diagnose the failing query.",
    ["E_DB_LOCKED", "Diagnose the failing query."],
    [],
  ],
  [
    "partial reply",
    "User: Finish the test.\nAssistant: Started writing case 4",
    ["Finish the test.", "Started writing case 4"],
    [],
  ],
  [
    "code",
    "User: Run the test.\nAssistant: ```js\nassert.equal(2, 2);\n```\nUser: Explain.",
    ["assert.equal(2, 2);", "Explain."],
    [],
  ],
  [
    "repeat project",
    "User: Add retry handling.",
    ["Add retry handling.", "No external services"],
    [],
    [{ kind: "Constraint", text: "No external services" }],
  ],
];
const totals = {};
const rows = [];
for (const [scenario, text, required, stale, notes = []] of cases) {
  const turns = parse(text);
  const methods = {
    "v1 input": v1(turns),
    "last 2000": text.slice(-2000),
    "v2 one-time": compose({ text, limit: 2000 }).draft,
    "v2 project": compose({ text, notes, limit: 2000 }).draft,
  };
  const row = { scenario };
  for (const [method, draft] of Object.entries(methods)) {
    const t = (totals[method] ??= {
      found: 0,
      required: 0,
      oldMentions: 0,
      characters: 0,
    });
    const found = required.filter((s) => draft.includes(s)).length;
    row[method] = found + "/" + required.length;
    t.found += found;
    t.required += required.length;
    t.oldMentions += stale.filter((s) => draft.includes(s)).length;
    t.characters += draft.length;
  }
  rows.push(row);
}
console.table(rows);
console.table(totals);
console.log(
  "Synthetic substring coverage only. V1 is pre-summary input. V2 project has explicit notes in two cases.",
);
