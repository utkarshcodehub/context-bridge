import { norm, redact } from "./engine.js";
export const kinds = [
  "Decision",
  "Constraint",
  "Goal",
  "Preference",
  "Question",
  "Progress",
  "Note",
];
export const legacyKey = "context_bridge_memories";
export const oldKey = "context_bridge_api_key";

function clean(s, length = 1500) {
  return typeof s === "string" ? redact(s).trim().slice(0, length) : "";
}

// Never spread old records into new storage. v1 retained rawTurns and page URLs.
export function legacyOptions(records) {
  const options = [];
  for (const record of Object.values(records || {})) {
    const s = record?.summary;
    if (!s || typeof s !== "object") continue;
    const notes = [];
    const seen = new Set();
    function add(kind, list) {
      for (const raw of Array.isArray(list) ? list : []) {
        const text = clean(raw);
        if (!text || seen.has(norm(text)) || text === "Unknown") continue;
        seen.add(norm(text));
        notes.push({
          kind,
          text,
          origin:
            "V1 summary · " +
            (clean(record.sourcePlatform, 32) || "unknown source"),
        });
      }
    }
    add("Goal", [s.userGoal]);
    add("Decision", s.decisions);
    add("Note", s.keyFacts);
    add("Question", s.openQuestions);
    if (notes.length)
      options.push({
        name:
          clean(record.label, 64) || clean(s.topic, 64) || "Imported project",
        notes,
      });
  }
  return options;
}

export function revision(target, input, replaces = "") {
  const text = input.text.trim();
  if (!text || text.length > 1500)
    throw Error("Enter a note of up to 1,500 characters.");
  if (
    target.notes.some(
      (n) => !n.retired && norm(n.text) === norm(text) && n.id !== replaces,
    )
  )
    throw Error("Already saved in this project.");
  const prior = target.notes.find((n) => n.id === replaces && !n.retired);
  if (replaces && !prior) throw Error("This note changed. Reopen the editor.");
  const id = crypto.randomUUID();
  const note = {
    id,
    group: prior?.group || prior?.id || id,
    kind: input.kind,
    text,
    origin: input.origin,
    at: Date.now(),
    pinned: prior?.pinned || false,
  };
  if (prior) {
    prior.retired = true;
    prior.replacedBy = id;
  }
  target.notes.unshift(note);
}

export function restore(project, item) {
  // Support earlier preview data that only has forward links.
  const family = new Set([item.group || item.id]);
  const links = new Map();
  for (const n of project.notes) {
    const ids = [n.id, n.group, n.replacedBy].filter(Boolean);
    for (const id of ids) links.set(id, [...(links.get(id) || []), ...ids]);
  }
  for (const id of family)
    for (const next of links.get(id) || []) family.add(next);
  if (
    project.notes.some(
      (n) =>
        !n.retired && !family.has(n.id) && norm(n.text) === norm(item.text),
    )
  )
    throw Error("That note is already active.");
  for (const n of project.notes)
    if (family.has(n.id)) {
      n.group = item.group || item.id;
      n.retired = n.id !== item.id;
      delete n.replacedBy;
    }
}

export function projectBackup(project) {
  return JSON.stringify(
    {
      format: "context-bridge/2",
      name: project.name,
      notes: project.notes
        .filter((n) => !n.retired)
        .map(({ kind, text, origin, pinned }) => ({
          kind,
          text,
          origin,
          pinned: !!pinned,
        })),
    },
    null,
    2,
  );
}
export function readBackup(text) {
  const data = JSON.parse(text);
  if (
    data?.format !== "context-bridge/2" ||
    !clean(data.name, 64) ||
    !Array.isArray(data.notes) ||
    data.notes.length > 2000
  )
    throw Error("Choose a Context Bridge v2 project backup.");
  const notes = data.notes.map((n) => {
    if (
      !kinds.includes(n?.kind) ||
      typeof n.text !== "string" ||
      !n.text.trim() ||
      n.text.length > 1500
    )
      throw Error("Invalid project note.");
    return {
      kind: n.kind,
      text: n.text.trim(),
      origin: clean(n.origin, 90) || "Backup",
      pinned: n.pinned === true,
    };
  });
  return { name: clean(data.name, 64), notes };
}
export function importProject(name, notes) {
  return {
    id: crypto.randomUUID(),
    name,
    notes: notes.map(({ kind, text, origin, pinned }) => ({
      id: crypto.randomUUID(),
      kind,
      text,
      origin,
      pinned: !!pinned,
      at: Date.now(),
    })),
  };
}
