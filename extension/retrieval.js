const ignore = new Set(
  "the this that then here where from for and was with you your have what how are will can should use using write make add fix show please continue work done chosen chose let's into without about now keep must need needs want project next tasks user assistant app build tests test help me review use only decision current".split(
    " ",
  ),
);
const tokens = (s) =>
  (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(
    (w) => w.length >= 3 && !ignore.has(w),
  );
export const words = (s) => new Set(tokens(s));
export function overlap(a, b) {
  let n = 0;
  for (const term of b) if (a.has(term)) n++;
  return n;
}
// Lexical BM25 over active notes in the selected project. Context categories
// give a weaker match than exact names. Pins and constraints are always eligible.
const concepts = [
  /\b(?:sqlite|duckdb|postgres(?:ql)?|schema|mysql|database|sql|migrations?)\b/i,
  /\b(?:offline|on.device|local.only|no network|without (?:an? )?internet)\b/i,
  /\b(?:deploy(?:ment)?|hosting|production|publish|release)\b/i,
  /\b(?:sign.in|login|authentication|oauth)\b/i,
];
function scored(notes, query) {
  const q = words(query);
  const categories = concepts.filter((c) => c.test(query));
  const df = new Map();
  let length = 0;
  const documents = notes
    .filter((n) => !n.retired)
    .map((n) => {
      const terms = tokens(n.text);
      const tf = new Map();
      for (const word of terms)
        if (q.has(word)) tf.set(word, (tf.get(word) || 0) + 1);
      for (const word of tf.keys()) df.set(word, (df.get(word) || 0) + 1);
      length += terms.length;
      return { n, tf, size: terms.length };
    });
  const avg = length / documents.length || 1;
  return documents
    .map(({ n, tf, size }) => {
      let score = 0;
      for (const [term, count] of tf) {
        const freq = df.get(term);
        const idf = Math.log(
          1 + (documents.length - freq + 0.5) / (freq + 0.5),
        );
        score +=
          (idf * count * 2.2) / (count + 1.2 * (0.25 + (0.75 * size) / avg));
      }
      if (categories.some((c) => c.test(n.text))) score += 0.15;
      return { n, score, tier: n.pinned ? 2 : n.kind === "Constraint" ? 1 : 0 };
    })
    .sort(
      (a, b) =>
        b.tier - a.tier || b.score - a.score || (b.n.at || 0) - (a.n.at || 0),
    );
}
export function rank(notes, query) {
  return scored(notes, query).map((row) => row.n);
}
export function selectNotes(notes, query, onlyNotes) {
  // Opening project notes without a task is an explicit request to review all.
  // With a task, omit optional notes with no shared evidence.
  return scored(notes, query)
    .filter((row) => onlyNotes || row.tier || row.score > 0)
    .map((row) => row.n);
}

const repos = (s) =>
  (
    s.toLowerCase().match(/(?:^|[^\w.-])github\.com\/[\w.-]+\/[\w.-]+/g) || []
  ).map((x) =>
    x
      .slice(x.indexOf("github.com"))
      .replace(/\.$/, "")
      .replace(/\.git$/, ""),
  );
const phrase = (s) =>
  " " +
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() +
  " ";
export function matchProject(projects, source) {
  if (!projects.length || !source.trim()) return null;
  const text = phrase(source),
    urls = new Set(repos(source)),
    query = words(source);
  const docs = projects.map((project) => {
    const active = project.notes.filter((n) => !n.retired);
    const name = phrase(project.name);
    const repo =
      urls.size && active.some((n) => repos(n.text).some((r) => urls.has(r)));
    const matches = name.trim().length >= 4 && text.includes(name);
    const reason = repo
      ? "Matching repository"
      : matches
        ? "Project name mentioned"
        : "";
    return { project, active, reason };
  });
  const direct = docs.filter((d) => d.reason);
  if (direct.length > 1) return null;
  if (direct.length === 1)
    return { project: direct[0].project, reason: direct[0].reason };
  // Require three distinctive terms in one active note, not scattered generic
  // words across the entire project. Ambiguity always means no suggestion.
  const owners = new Map();
  const entries = docs.map(({ project, active }) => {
    const sets = active.map((n) => words(n.text));
    for (const terms of sets)
      for (const word of terms) {
        if (query.has(word))
          owners.set(
            word,
            owners.has(word) && owners.get(word) !== project ? null : project,
          );
      }
    return { project, sets };
  });
  const hits = entries.filter(({ project, sets }) =>
    sets.some((terms) => {
      let count = 0;
      for (const word of terms)
        if (word.length >= 5 && owners.get(word) === project) count++;
      return count >= 3;
    }),
  );
  return hits.length === 1
    ? { project: hits[0].project, reason: "Matching project terms" }
    : null;
}
