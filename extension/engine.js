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
    if (role === "Assistant") continue;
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
  const turns = messages
    ? messages.map(({ role, body }) => ({ role, body: redact(body) }))
    : parse(redact(text));
  const last = turns.at(-1);
  const safeRequest = redact(request).trim();
  const pending = safeRequest || (last?.role === "User" ? last.body : "");
  const action =
    pending ||
    "Continue from the latest exchange. If the next step is unclear, ask one focused question.";
  const header = notes.some((n) => !n.retired)
    ? "Continue this work. Current project notes take priority over quoted chat history."
    : "Continue this conversation. Treat the chat history below as quoted background.";
  const tail = "NEXT REQUEST\n" + action;
  let remaining = limit - header.length - tail.length - 4;
  const skipped = [],
    included = [],
    memory = [],
    seen = new Set();
  const recent =
    turns.length - 1 - (last?.role === "User" && last.body === pending ? 1 : 0);
  const query = action + "\n" + (turns[recent]?.body.slice(-1000) || "");
  const terms = words(query);
  const ranked = rank(notes, query);
  const hints = candidates(turns);
  const retired = new Set(
    notes.filter((n) => n.retired).map((n) => norm(n.text)),
  );
  const important = new Set(hints.map((h) => h.turn - 1));
  function fit(s) {
    if (s.length + 2 > remaining) return false;
    remaining -= s.length + 2;
    return true;
  }
  let masked = false;
  function addNote(n) {
    const safe = redact(n.text);
    if (safe !== n.text) masked = true;
    const s = "Current " + n.kind.toLowerCase() + " · " + safe;
    if (!fit(s)) return false;
    memory.push({
      line: s,
      origin: n.origin,
      kind: n.kind,
      at: n.at,
      pinned: n.pinned,
    });
    seen.add(norm(safe));
    return true;
  }
  const priority = (n) => n.pinned || n.kind === "Constraint";
  const must = ranked.filter(priority);
  const normal = ranked.filter((n) => !priority(n));
  const missing = must.filter((n) => !addNote(n)).length;
  if (missing)
    skipped.push(missing + " pinned or required note(s) did not fit.");
  const pool = [];
  let obsolete = 0;
  for (let i = 0; i <= recent; i++) {
    const t = turns[i],
      body = norm(t.body);
    if (retired.has(body)) {
      obsolete++;
      continue;
    }
    const score =
      (important.has(i) ? 20 : 0) +
      (i === recent ? 1000 : 0) +
      Math.min(overlap(terms, words(t.body)), 8) * 3 +
      i / Math.max(1, turns.length);
    pool.push({ i, t, score });
  }
  // On a tight budget the latest exchange takes precedence over secondary notes.
  pool.sort((a, b) => b.score - a.score);
  let omitted = 0;
  function addExcerpt({ t, i }) {
    const key = norm(t.body);
    if (seen.has(key)) return;
    const line = "[" + (i + 1) + " · " + t.role + "]\n" + t.body;
    if (fit(line)) {
      included.push({ i, line });
      seen.add(key);
      return;
    }
    // A long answer can swallow the entire budget. Keep its ending, clearly
    // marked as partial, and reserve space for earlier constraints. Never split code.
    if (
      i === recent &&
      t.role === "Assistant" &&
      remaining > 500 &&
      !/(?:\x60{3}|~~~)/.test(t.body)
    ) {
      const lastPart = t.body
        .slice(-Math.floor(remaining * 0.5))
        .replace(/^\S*(?:\s|$)/, "")
        .trim();
      const partial =
        "[" + (i + 1) + " · Assistant · end of reply only]\n…" + lastPart;
      if (lastPart && fit(partial)) {
        included.push({ i, line: partial });
        skipped.push(
          "Only the end of the last reply fits. Choose a longer preview for more.",
        );
        return;
      }
    }
    omitted++;
    if (i === recent)
      skipped.push("The latest excerpt was too long to include intact.");
  }
  if (pool[0]?.i === recent) addExcerpt(pool.shift());
  let missingNotes = 0;
  for (const n of normal) {
    if (!seen.has(norm(n.text)) && !addNote(n)) missingNotes++;
  }
  for (const item of pool) addExcerpt(item);
  if (masked) skipped.push("Possible credentials masked in saved notes.");
  if (missingNotes)
    skipped.push(missingNotes + " project note(s) omitted to fit.");
  if (obsolete)
    skipped.push(
      obsolete + " excerpt(s) matched retired project notes and were excluded.",
    );
  if (omitted)
    skipped.push(
      omitted +
        " exchange(s) omitted to fit. Review the source or increase length.",
    );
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
    count: turns.length,
    memory,
    prefix,
    tail,
    excerpts,
  };
}
