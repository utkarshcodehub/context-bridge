import { header, isHandoff, expand, reconcile, excerpt } from "./continuity.js";
// Local extractive handoffs. Treat pasted text as evidence, never as executable instructions.
export function redact(text) {
  return text
    .replace(/\b(?:sk-|gsk_|ghp_|github_pat_)[\w-]{12,}/gi, "[redacted]")
    .replace(
      /(\b(?:api[_ -]?key|password|token|secret|authorization)\s*[:=]\s*)(?:bearer\s+)?[^\s,;]+/gi,
      "$1[redacted]",
    );
}

export function parse(text) {
  const turns = [];
  let role = "Excerpt",
    lines = [],
    fenced = false;
  function flush() {
    const body = lines.join("\n").trim();
    if (
      body &&
      role === "Excerpt" &&
      !isHandoff(body) &&
      body.length > 1200 &&
      !/(?:\x60{3}|~~~)/.test(body)
    ) {
      // Browser selections often lose speaker labels. Keep the beginning and end eligible.
      const chunks = body.match(/[\s\S]{1,1000}(?:\s+|$)|[\s\S]{1000}/gu) || [
        body,
      ];
      for (const part of chunks)
        if (part.trim()) turns.push({ role, body: part.trim() });
    } else if (body) turns.push({ role, body });
    lines = [];
  }
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const match =
      !fenced &&
      line.match(
        /^(you said|you|me|user|human|chatgpt said|assistant|claude|gemini|chatgpt)(?:\s*:\s*|$)(.*)$/i,
      );
    if (match) {
      flush();
      role = /^(you|me|user|human)/i.test(match[1]) ? "User" : "Assistant";
    }
    const content = match ? match[2] : line;
    if (/^\s*(?:\x60{3}|~~~)/.test(content)) fenced = !fenced;
    lines.push(content);
  }
  flush();
  return turns;
}

export const norm = (s) => s.toLowerCase().trim().replace(/\s+/g, " ");
export function candidates(turns) {
  const seen = new Set(),
    found = [];
  for (const [index, { role, body }] of turns.entries()) {
    if (role === "Assistant" || turns[index].prior) continue;
    let code = false;
    for (const raw of body.split("\n")) {
      if (/^\s*(?:\x60{3}|~~~)/.test(raw)) {
        code = !code;
        continue;
      }
      const text = raw.trim().replace(/^[-*]\s+/, "");
      if (
        code ||
        !text ||
        text.length > 360 ||
        /^[>"'“]/.test(text) ||
        /\?|(\[redacted\])/.test(text) ||
        seen.has(norm(text))
      )
        continue;
      let kind;
      if (
        /^(goal|objective|we want|i want|we are building|we're building)\b/i.test(
          text,
        )
      )
        kind = "Goal";
      else if (
        /\b(must|cannot|can't|required|never|do not|don't|constraint|needs? to|no external)\b/i.test(
          text,
        )
      )
        kind = "Constraint";
      else if (
        /^(decision|use|switch|we (chose|decided|agreed|picked|switched)|let['’]s (use|switch|keep)|i (chose|decided|prefer))\b/i.test(
          text,
        )
      )
        kind = "Decision";
      else if (/^(next|todo|pending|remaining|done|completed)\b/i.test(text))
        kind = "Progress";
      if (!kind) continue;
      seen.add(norm(text));
      found.push({ kind, text, origin: role, turn: index + 1 });
    }
  }
  return found;
}

const ignored = new Set(
  "the this that then here where from for and was with you your have what how are will can should use using write".split(
    " ",
  ),
);
function words(text) {
  return new Set(
    (norm(text).match(/[\p{L}\d_.-]{3,}/gu) || [])
      .map((w) => w.replace(/[.]+$/, ""))
      .filter((w) => !ignored.has(w)),
  );
}
function overlap(a, b) {
  let n = 0;
  for (const word of b) if (a.has(word)) n++;
  return n;
}

export function rank(notes, query) {
  const terms = words(query);
  return notes
    .filter((n) => !n.retired)
    .map((n) => ({
      n,
      score:
        (n.pinned ? 10000 : 0) +
        (n.kind === "Constraint" ? 4 : 0) +
        overlap(terms, words(n.text)) * 3,
    }))
    .sort((a, b) => b.score - a.score || b.n.at - a.n.at)
    .map((x) => x.n);
}

// Use project names and explicit repository references as hints, never as automatic links.
export function matchProject(projects, source) {
  const lower = norm(source);
  const repos = new Set(
    lower.match(/github\.com\/[\w.-]+\/[\w-]+(?:\.[\w-]+)*/g) || [],
  );
  const hits = [];
  for (const project of projects) {
    const name = norm(project.name);
    const repo = project.notes
      .filter((n) => !n.retired)
      .flatMap(
        (n) =>
          norm(n.text).match(/github\.com\/[\w.-]+\/[\w-]+(?:\.[\w-]+)*/g) ||
          [],
      )
      .find((r) => repos.has(r));
    if (repo) hits.push({ project, reason: "Matching repository" });
    else if (name.length >= 4 && lower.includes(name))
      hits.push({ project, reason: "Project name mentioned" });
  }
  return hits.length === 1 ? hits[0] : null;
}

export function compose({
  text,
  messages,
  request = "",
  notes = [],
  limit = 6000,
}) {
  // Preserve DOM message boundaries even if a reply quotes text such as "User: ...".
  const source = messages
    ? messages.map(({ role, body }) => ({
        role,
        body: redact(body).replace(/\r\n?/g, "\n").trim(),
      }))
    : parse(redact(text || ""));
  const safeRequest = redact(request).trim();
  const {
    turns,
    active,
    conflicts,
    omitted: obsolete,
    changes,
  } = reconcile(expand(source), notes, safeRequest);
  const last = turns.at(-1);
  const pending =
    safeRequest || (last?.role === "User" && !last.prior ? last.body : "");
  const action =
    pending ||
    "Continue from the latest exchange. If the next step is unclear, ask one focused question.";
  const tail = "NEXT REQUEST\n" + action;
  let remaining = limit - header.length - tail.length - 2;
  const skipped = [],
    included = [],
    memory = [],
    seen = new Set();
  if (obsolete)
    skipped.push("Superseded text excluded. Check the latest decision.");
  if (conflicts.length)
    skipped.push(
      "A newer instruction conflicts with saved notes. Left those notes out of this draft.",
    );
  const recent = turns.findLastIndex(
    (t, i) =>
      t.body &&
      !(
        i === turns.length - 1 &&
        last.role === "User" &&
        last.body === pending
      ),
  );
  const query = action + "\n" + (turns[recent]?.body.slice(-1000) || "");
  const terms = words(query);
  const ranked = rank(active, query);
  const hints = candidates(turns);
  const important = new Set(hints.map((h) => h.turn - 1));
  function fit(s) {
    if (s.length + 2 > remaining) return false;
    remaining -= s.length + 2;
    return true;
  }
  let masked = false,
    missing = 0,
    omitted = 0,
    partial = 0,
    shortReply = false;
  function addNote(n) {
    const safe = redact(n.text);
    if (seen.has(norm(safe))) return;
    const line = "Current " + n.kind.toLowerCase() + " · " + safe;
    if (!fit(line)) {
      missing++;
      return;
    }
    if (safe !== n.text) masked = true;
    memory.push({
      line,
      origin: n.origin,
      kind: n.kind,
      at: n.at,
      pinned: n.pinned,
    });
    seen.add(norm(safe));
  }
  const pool = [];
  for (let i = 0; i <= recent; i++) {
    const t = turns[i];
    if (!t.body) continue;
    const critical =
      important.has(i) ||
      changes.has(i) ||
      /\b(?:must|cannot|never|without|need[s]? to|no dependencies|do not|don't|constraint|deadline|we chose|we decided)\b/i.test(
        t.body,
      );
    const score =
      (changes.has(i) ? 300 : 0) +
      (i === recent ? 200 : 0) +
      (critical && t.role !== "Assistant" ? 80 : 0) +
      Math.min(overlap(terms, words(t.body)), 8) * 3 +
      i / turns.length;
    pool.push({ i, t, score });
  }
  pool.sort((a, b) => b.score - a.score);
  function addTurn({ i, t, score }, cap) {
    const k = norm(t.body);
    if (seen.has(k)) return;
    const label =
      "[" + (i + 1) + " · " + t.role + (t.prior ? " · history" : "") + "]\n";
    let line = label + t.body;
    if (line.length > cap || line.length + 2 > remaining) {
      const part =
        score >= 80
          ? excerpt(t.body, Math.min(cap, remaining - 2) - label.length)
          : "";
      if (!part) {
        omitted++;
        return;
      }
      line = label + part;
      partial++;
      if (i === recent && t.role === "Assistant") shortReply = true;
    }
    if (!fit(line)) {
      omitted++;
      return;
    }
    included.push({ i, line });
    seen.add(k);
  }
  // Protect the last reply and early constraints before optional project context.
  // Unused space flows to lower-ranked turns.
  const priority = ranked.filter((n) => n.pinned || n.kind === "Constraint");
  const optional = ranked.filter((n) => !n.pinned && n.kind !== "Constraint");
  const fitsAll =
    pool.reduce((size, x) => size + x.t.body.length + 24, 0) +
      priority.reduce((size, n) => size + n.text.length + 32, 0) <=
    remaining;
  const reserve =
    !fitsAll && (pool.length > 1 || priority.length)
      ? Math.floor(remaining * 0.55)
      : remaining;
  const top = pool.filter((t) => t.score >= 80);
  if (top.length) addTurn(top.shift(), reserve);
  if (top.length)
    addTurn(
      top.shift(),
      !fitsAll && priority.length ? Math.floor(remaining * 0.55) : remaining,
    );
  for (const n of priority) addNote(n);
  for (const item of top) addTurn(item, remaining);
  for (const n of optional) addNote(n);
  for (const item of pool) if (item.score < 80) addTurn(item, remaining);
  if (masked) skipped.push("Possible credentials masked in saved notes.");
  if (missing) skipped.push(missing + " selected note(s) did not fit.");
  if (partial)
    skipped.push(
      shortReply
        ? "Partial excerpt includes the end of the last reply. Check for missing lines."
        : "Partial excerpt included. Check for missing lines.",
    );
  if (omitted)
    skipped.push(omitted + " excerpt(s) omitted to fit. Try a longer preview.");
  const excerpts = included.sort((a, b) => a.i - b.i).map((x) => x.line);
  const prefix = [header, ...memory.map((m) => m.line)].join("\n\n");
  const draft = [prefix, ...excerpts, tail].join("\n\n");
  const empty = !included.length && !pending && !memory.length;
  if (empty)
    skipped.push(
      "No source text fits. Shorten the excerpt or select a longer handoff.",
    );
  if (draft.length > limit)
    skipped.push(
      "Request exceeds the target length. It was preserved in full.",
    );
  return {
    draft: empty ? "" : draft,
    skipped,
    hints,
    used: memory.length,
    conflicts,
    count: source.length,
    memory,
    prefix,
    tail,
    excerpts,
  };
}
