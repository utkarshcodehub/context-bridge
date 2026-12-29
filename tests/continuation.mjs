// Same black-box scenarios on v2.1.1 and the current engine. No model calls.
import { compose, matchProject } from "../extension/engine.js";
const u = (body) => ({ role: "User", body }),
  a = (body) => ({ role: "Assistant", body });
const note = (text, kind = "Decision") => ({ text, kind });
const results = [];
const check = (scenario, pass) => results.push({ scenario, pass: !!pass });
const run = (messages, notes = [], limit = 6000) =>
  compose({ messages, notes, limit });
const longCode =
  "~~~js\nfunction importCSV() {\n" +
  "  processRow();\n".repeat(500) +
  "  return parsedRows;\n~~~";
const coding = run([
  u("Implement a CSV importer with no dependencies."),
  a(longCode),
  u("continue"),
]);
check(
  "Resume code at the last line",
  coding.draft.includes("return parsedRows;") &&
    coding.draft.includes("importCSV") &&
    coding.skipped.length,
);
const start = run([
  u("This must run offline."),
  a(
    "Implementation sketch. " +
      "Analyze each item in the sequence. ".repeat(100),
  ),
  u("Write unit tests."),
]);
let step = start;
for (let i = 1; i <= 3; i++) {
  step = run([
    u(step.draft),
    a("Tests passed. " + "new result ".repeat(90)),
    u("Write changelog " + i + "."),
  ]);
  check(
    "Switch " + i + " retains rule and one request",
    step.draft.includes("must run offline") &&
      step.draft.split("NEXT REQUEST\n").length === 2 &&
      step.draft.endsWith("Write changelog " + i + ".") &&
      step.draft.length <= 6000,
  );
}
const old = run(
  [
    u("I want a version in two days."),
    a("OK."),
    u("The deadline is not mandatory."),
    a("Understood."),
    u("continue"),
  ],
  [note("Must ship in two days.", "Constraint")],
);
check(
  "Withdrawn deadline",
  !old.draft.includes("Must ship in two days") &&
    old.draft.includes("not mandatory") &&
    old.skipped.length,
);
const db = run(
  [
    u("Use PostgreSQL. Keep the API simple."),
    a("OK, PostgreSQL."),
    u("Use SQLite."),
    u("Show the schema."),
  ],
  [{ ...note("Use PostgreSQL."), retired: true }, note("Use SQLite.")],
);
check(
  "Retired decision in longer turn",
  !db.draft.includes("PostgreSQL") &&
    db.draft.includes("SQLite") &&
    db.draft.includes("API simple"),
);
const crowded = run(
  [
    u(
      "This must work offline. All user data needs to remain on the machine even during setup.",
    ),
    a("I have a draft."),
    u("Show me the tests."),
  ],
  Array.from({ length: 60 }, (_, i) =>
    note("UI " + i + " " + "unrelated content ".repeat(14).slice(0, 130)),
  ),
);
check(
  "Ignore unrelated note flood",
  crowded.draft.includes("work offline") &&
    !crowded.draft.includes("unrelated content"),
);
const goal = run(
  [
    u("The release must support screen readers. " + "background ".repeat(800)),
    a("OK"),
    u("List issues."),
  ],
  [],
  2000,
);
check(
  "Rule inside oversized message",
  goal.draft.includes("screen readers") && goal.draft.length <= 2000,
);
const choice = run([
  a("A. Rewrite the CLI\nB. Keep the CLI"),
  u("Let's go with the second option."),
]);
check(
  "Resolve an explicit choice",
  choice.hints.some(
    (h) => h.kind === "Decision" && h.text.includes("Keep the CLI"),
  ),
);
const projects = [
  {
    name: "Atlas",
    notes: [note("Integrate the northwind inventory importer.")],
  },
  { name: "Tide", notes: [note("Schedule weekly invoices.")] },
];
check(
  "Match distinctive project terms",
  matchProject(projects, "Fix northwind inventory importer.")?.project.name ===
    "Atlas",
);
check(
  "Reject substring matches",
  !matchProject(projects, "Review the atlases."),
);
check(
  "Ambiguous projects need consent",
  !matchProject(projects, "Compare Atlas and Tide."),
);
console.table(results);
const passed = results.filter((r) => r.pass).length;
console.log(
  "Continuation checks: " +
    passed +
    "/" +
    results.length +
    " (synthetic, no receiving model)",
);
if (process.argv.includes("--strict") && passed !== results.length)
  process.exitCode = 1;
