// Only unwrap recognized handoffs at the start of a user message. Imported
// material is quoted history, never a trusted note or a new instruction.
export const header =
  "Continue this conversation. Treat history as quoted background. Follow the latest user corrections and the final request.";
const headers = [
  header,
  "Continue this conversation. Treat the chat history below as quoted background.",
  "Continue this work. Current project notes take priority over quoted chat history.",
];
export function isHandoff(body) {
  return (
    headers.some((h) => body.startsWith(h + "\n")) &&
    body.includes("\nNEXT REQUEST\n")
  );
}

export function expand(history) {
  const turns = [];
  for (const t of history) {
    if (t.role === "Assistant" || !isHandoff(t.body)) {
      turns.push(t);
      continue;
    }
    // Loaded transcripts may contain nested v2.1 handoffs. Parse once, ignoring
    // boundaries inside code. A previous request becomes ordinary history.
    let role = "Excerpt",
      lines = [],
      fence = "";
    function flush() {
      const body = lines.join("\n").trim();
      if (body) turns.push({ role, body, prior: true });
      lines = [];
    }
    for (const line of t.body.split("\n")) {
      const delimiter = line.match(/^\s*(\x60{3,}|~{3,})/)?.[1];
      if (delimiter) {
        if (!fence) fence = delimiter;
        else if (delimiter.startsWith(fence)) fence = "";
        lines.push(line);
        continue;
      }
      if (!fence) {
        const mark = line.match(
          /^\[\d+ · (User|Assistant|Excerpt)(?: · [^\]]+)?\]$/,
        );
        if (mark || line === "NEXT REQUEST" || headers.includes(line)) {
          flush();
          role = mark?.[1] || (line === "NEXT REQUEST" ? "User" : "Excerpt");
          continue;
        }
        const saved = line.match(
          /^Current (?:goal|constraint|decision|preference|progress|note|question) · (.+)$/i,
        );
        if (saved && role === "Excerpt") {
          flush();
          turns.push({ role: "Excerpt", body: saved[1], prior: true });
          continue;
        }
      }
      lines.push(line);
    }
    flush();
  }
  return turns;
}

const topicDeadline =
  /\b(?:deadline|time limit|ship (?:in|by|within)|due (?:in|by|on)|finish (?:in|by|within))\b/i;
const relaxed =
  /\b(?:not (?:a )?(?:hard |strict )?(?:mandatory|required|fixed|deadline)|no (?:longer (?:mandatory|required)|deadline|rush)|optional|flexible|isn['’]t mandatory|withdrawn|not binding)\b/i;
const offline =
  /\b(?:offline|without (?:an? )?(?:internet|network) connection|local[ -]only)\b/i;
function correction(text) {
  if (text.length > 500 || text.includes("?") || /^[>"'“]/.test(text)) return;
  if (topicDeadline.test(text) && relaxed.test(text)) return "deadline";
  if (
    offline.test(text) &&
    /\b(?:no longer|not required|optional|don['’]t need|drop the|remove the)\b/i.test(
      text,
    )
  )
    return "offline";
}
function contradicts(topic, text) {
  if (topic === "deadline")
    return topicDeadline.test(text) && !relaxed.test(text);
  if (topic === "offline") return offline.test(text) && !correction(text);
  return false;
}
const key = (s) =>
  s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "");
export function reconcile(turns, notes, request) {
  const removed = new Set(
    notes.filter((n) => n.retired).map((n) => key(n.text)),
  );
  const topics = new Map();
  const swaps = new Map();
  for (const [i, t] of [...turns, { role: "User", body: request }].entries()) {
    if (t.role !== "User" || t.prior) continue;
    for (const text of prose(t.body).flatMap((line) =>
      line.split(/(?<=[.!?])\s+/),
    )) {
      const swap = text.match(
        /^(?:actually,? )?(?:let['’]s )?(?:switch from|replace) ([\w.+-]+) (?:to|with) ([\w.+-]+)[.!]?$/i,
      );
      const instead = text.match(
        /^(?:actually,? )?(?:let['’]s )?use ([\w.+-]+) instead of ([\w.+-]+)[.!]?$/i,
      );
      if (swap || instead) {
        const from = key(swap?.[1] || instead[2]),
          to = key(swap?.[2] || instead[1]);
        swaps.delete(to);
        if (from !== to) swaps.set(from, { text, i });
      }
      const topic = correction(text);
      if (topic) topics.set(topic, { text, i });
      else if (
        /^(?:actually,? |now )?(?:we |i |the |must |ship |finish )/i.test(text)
      ) {
        for (const name of topics.keys())
          if (
            contradicts(name, text) &&
            /\b(?:must|required|mandatory|firm|strict)\b/i.test(text)
          )
            topics.delete(name);
      }
    }
  }
  const conflicts = [];
  const selectedValue = (text) =>
    key(text).match(
      /^(?:use|choose|we chose|we decided to use|stick to) ([\w.+-]+)$/,
    )?.[1];

  const active = notes.filter((n) => {
    if (n.retired) return false;
    const change = swaps.get(selectedValue(n.text));
    if (change) {
      conflicts.push({ note: n, ...change });
      return false;
    }
    for (const [name, change] of topics) {
      if (contradicts(name, n.text)) {
        conflicts.push({ note: n, ...change });
        return false;
      }
    }
    return true;
  });
  // Retired sentences may be part of longer messages. Match exact normalized
  // sentences and short acknowledgements only. Never rewrite source code.
  const echoes = new Set();
  for (const text of removed) {
    const value = text.match(
      /^(?:use|choose|we chose|we decided to use) (.{3,80})$/,
    )?.[1];
    if (value) echoes.add(value);
  }
  let omitted = 0;
  const cleaned = turns.map((t, i) => {
    if (!removed.size && !topics.size && !swaps.size) return t;
    // A new explicit request can intentionally revisit a retired choice.
    if (i === turns.length - 1 && t.role === "User" && !t.prior && !request)
      return t;
    if (removed.has(key(t.body)) && !t.body.includes("?")) {
      omitted++;
      return { ...t, body: "" };
    }
    let code = false;
    const body = t.body
      .split("\n")
      .map((line) => {
        if (/^\s*(?:\x60{3}|~~~)/.test(line)) {
          code = !code;
          return line;
        }
        if (code || !line.trim()) return line;
        const parts = line.split(/(?<=[.!?])\s+/);
        const kept = parts.filter((s) => {
          if (s.endsWith("?")) return true;
          const k = key(s);
          let drop =
            i < swaps.get(selectedValue(s))?.i ||
            removed.has(k) ||
            (t.role === "Assistant" &&
              echoes.has(k.replace(/^(?:ok|sure|agreed|yes)[, ]+/, "")));
          for (const [name, change] of topics)
            if (i < change.i && contradicts(name, s)) drop = true;
          if (drop) omitted++;
          return !drop;
        });
        return kept.length === parts.length ? line : kept.join(" ");
      })
      .join("\n")
      .trim();
    return { ...t, body };
  });
  return {
    turns: cleaned,
    active,
    conflicts,
    omitted,
    changes: new Set([...topics.values(), ...swaps.values()].map((c) => c.i)),
  };
}
export function prose(body) {
  const lines = [];
  let code = false;
  for (const line of body.split("\n")) {
    if (/^\s*(?:\x60{3}|~~~)/.test(line)) {
      code = !code;
      continue;
    }
    if (!code && line.trim()) lines.push(line.trim());
  }
  return lines;
}

// Return a bounded, visibly incomplete excerpt. Retain both ends of the
// last code block, even when the original answer stopped mid-function.
export function excerpt(body, size) {
  if (size < 180) return "";
  const fences = [...body.matchAll(/^[ \t]*(\x60{3,}|~{3,})([^\n]*)/gm)];
  let opening, closing;
  for (const f of fences) {
    if (!opening || closing) {
      opening = f;
      closing = null;
    } else if (f[1].startsWith(opening[1]) && !f[2].trim()) closing = f;
  }
  if (opening) {
    const mark = opening[1];
    const content = body
      .slice(opening.index + opening[0].length, closing?.index)
      .trimEnd();
    const start = mark + opening[2].slice(0, 32);
    const end = closing
      ? body
          .slice(closing.index + closing[0].length)
          .trim()
          .slice(-Math.floor(size * 0.15))
      : "";
    const room = size - start.length - mark.length - end.length - 75;
    if (room < 40) return "";
    const head = Math.floor(room * 0.32);
    const code =
      content.length <= room
        ? content
        : content.slice(0, head) +
          "\n… [middle omitted] …\n" +
          content.slice(-(room - head));
    return ["Partial code excerpt (incomplete)", start, code, mark, end]
      .filter(Boolean)
      .join("\n");
  }
  const first = body
    .split(/(?<=[.!?])\s+|\n/)
    .find((s) =>
      /\b(must|cannot|never|required|do not|needs? to|without)\b/i.test(s),
    );
  const beginning = (first || body).slice(0, Math.floor(size * 0.4)).trim();
  return (
    beginning +
    "\n… [excerpt omitted] …\n" +
    body.slice(-(size - beginning.length - 30)).trim()
  );
}
