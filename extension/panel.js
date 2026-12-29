import { installCapture } from "./quick.js";
import {
  revision,
  restore,
  kinds,
  legacyKey,
  oldKey,
  legacyOptions,
  projectBackup,
  readBackup,
  importProject,
} from "./memory.js";
import { capability, localSummary } from "./ai.js";
import { compose, norm, redact, matchProject } from "./engine.js";

const $ = (id) => document.getElementById(id);
const targets = {
  ChatGPT: "https://chatgpt.com/",
  Claude: "https://claude.ai/new",
  Gemini: "https://gemini.google.com/app",
};
const paths = {
  back: "M21 12H3m7-7-7 7 7 7",
  shield:
    "M12 3 4 6v6c0 4.5 4.5 8 8 9 3.5-1 8-4.5 8-9V6L12 3ZM8.5 12l2.5 2.5 4.5-5",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  paste:
    "M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 12h8M8 16h5",
  adjust:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  pencil: "M15 5l4 4M4 20l4-1 13-13-4-4L4 15v5z",
  copy: "M8 8h12v13H8zM4 16V3h12",
  arrow: "M3 12h18m-7-7 7 7-7 7",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
};
for (const el of document.querySelectorAll("[data-icon]")) {
  el.innerHTML =
    '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[el.dataset.icon] +
    '"/></svg>';
}
const el = (tag, text, cls = "") =>
  Object.assign(document.createElement(tag), {
    textContent: text,
    className: cls,
  });
function btn(text, action, cls) {
  const b = el("button", text, cls);
  b.type = "button";
  b.onclick = action;
  return b;
}
let timer;
function toast(msg) {
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 3600);
}
function modal(title, fields, ok, submit) {
  $("title").textContent = title;
  $("body").replaceChildren(...fields);
  $("ok").textContent = ok;
  $("cancel").hidden = !submit;
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    $("ok").disabled = true;
    try {
      if (!submit || (await submit()) !== false) $("dialog").close();
    } catch (err) {
      $("body").append(el("p", err.message, "danger"));
    } finally {
      $("ok").disabled = false;
    }
  };
  $("dialog").showModal();
  $("dialog").querySelector("input,textarea")?.focus();
}
$("cancel").onclick = () => $("dialog").close();
$("help").onclick = () =>
  modal(
    "How it works",
    [
      el(
        "p",
        "On Claude, ChatGPT or Gemini, click the extension icon, then Preview chat. Only loaded messages are included. Scroll back in the original chat if older messages are missing.",
      ),
      el(
        "p",
        "Edit the preview before copying. Copy & open also opens the selected assistant. Paste there when ready. Nothing sends automatically.",
      ),
      el(
        "p",
        "Your projects and approved notes stay in this Chrome profile. Any v1 records remain until cleared from Projects. Close the panel to discard temporary input. Copying replaces your clipboard. Pasting shares the draft with the destination.",
      ),
      el(
        "p",
        "Use Projects to change or delete notes. Retire keeps a note in history and stops using it. Optional Chrome AI runs on your device where supported. No account, analytics or hosted AI calls.",
      ),
    ],
    "Got it",
  );

let projects = [],
  page = "start",
  handoff = "start",
  selected = "",
  activeDraft = "",
  originalBudget = "6000",
  currentInput = "",
  incoming = "";
let draftProject = "",
  draftNotes = "[]";
const project = (id) => projects.find((p) => p.id === id);
const getData = async () =>
  (await chrome.storage.local.get("projects")).projects || [];
function options(id, empty, chosen) {
  $(id).replaceChildren(
    ...(empty ? [new Option(empty, "")] : []),
    ...projects.map((p) => new Option(p.name, p.id)),
  );
  if (project(chosen)) $(id).value = chosen;
}
function menus() {
  options("project", "No project", selected);
  selected = $("project").value;
  options("manage", projects.length ? "" : "No projects", $("manage").value);
  $("manage").parentElement.hidden = !projects.length;
  scope();
  renderNotes();
}
async function change(fn) {
  await navigator.locks.request("context-bridge-projects", async () => {
    const next = await getData();
    fn(next);
    await chrome.storage.local.set({ projects: next });
    projects = next;
  });
  menus();
}
function show(next) {
  if (next !== "review") cancelSummary();
  if (next === "review" && draftProject && !project(draftProject)) {
    next = "start";
    toast("Project removed. Review a new handoff.");
  }
  page = next;
  if (next !== "memory") handoff = next;
  for (const key of ["start", "memory", "review"]) $(key).hidden = key !== next;
  $("transfer").setAttribute("aria-pressed", next !== "memory");
  $("library").setAttribute("aria-pressed", next === "memory");
  if (next === "memory") {
    $("find").value = "";
    renderNotes();
    checkLegacy();
  }
  window.scrollTo(0, 0);
}
$("transfer").onclick = () => show(handoff);
$("library").onclick = () => {
  if (project(selected)) $("manage").value = selected;
  show("memory");
};
function scope() {
  const p = project(selected);
  $("prepare").hidden = !(
    $("source").value.trim() ||
    $("task").value.trim() ||
    p?.notes.some((n) => !n.retired)
  );
  const hasSource = !!$("source").value.trim();
  $("currentSource").classList.toggle("compactSource", hasSource);
  $("manualTitle").textContent = hasSource ? "Chat text" : "Paste or import";
  $("prepareLabel").textContent = hasSource ? "Preview text" : "Preview notes";
  if (!hasSource && $("task").value.trim())
    $("prepareLabel").textContent = "Preview request";
  const active = p?.notes.filter((n) => !n.retired).length || 0;
  $("scope").hidden = !p;
  $("scope").textContent = active
    ? active + " active " + (active === 1 ? "note" : "notes")
    : "No saved notes yet";
  $("extraBadge").hidden = !p && !$("task").value.trim();
  $("extraBadge").textContent = p?.name || "Added";
  $("suggest").hidden = $("reviewProject").hidden = true;
  if (!p && $("source").value.trim()) {
    const hit = matchProject(projects, $("source").value);
    if (hit) {
      const m = hit.project;
      $("suggest").replaceChildren(
        hit.reason + ". ",
        btn("Use " + m.name + "?", () => choose(m.id)),
      );
      $("suggest").hidden = false;
      const link = btn("Include " + m.name + "?", () => {
        if (
          $("draft").value !== activeDraft &&
          !confirm(
            "Replace your edited preview with a new one including project notes?",
          )
        )
          return;
        activeDraft = $("draft").value;
        choose(m.id);
        review();
      });
      link.title =
        hit.reason + ". Preview this project’s relevant notes before copying.";
      $("reviewProject").replaceChildren(link);
      $("reviewProject").hidden = false;
    }
  }
}
function choose(id) {
  selected = id;
  $("project").value = id;
  scope();
}
$("project").onchange = () => {
  const next = $("project").value;
  if (
    next &&
    selected &&
    next !== selected &&
    ($("source").value.trim() || $("task").value.trim())
  ) {
    if (
      !confirm(
        "This chat is linked to another project. Include its text in the new project handoff?",
      )
    ) {
      $("project").value = selected;
      return;
    }
  }
  choose(next);
};
$("manage").onchange = () => {
  $("find").value = "";
  renderNotes();
};
$("find").oninput = renderNotes;
function field(label, control) {
  const box = el("label", label);
  box.append(control);
  return box;
}
function newProject() {
  const name = document.createElement("input");
  name.required = true;
  name.maxLength = 64;
  name.placeholder = "e.g. Offline demo";
  modal(
    "Create a project",
    [
      field("Project name", name),
      el("p", "Only the notes you approve will be saved to this browser."),
    ],
    "Create",
    async () => {
      const value = name.value.trim(),
        id = crypto.randomUUID();
      if (!value) throw Error("Enter a project name.");
      await change((list) => {
        if (list.some((p) => norm(p.name) === norm(value)))
          throw Error("That name is already in use.");
        list.push({ id, name: value, notes: [] });
      });
      $("find").value = "";
      if (page === "start") choose(id);
      $("manage").value = id;
      renderNotes();
      toast("Project created");
    },
  );
}
for (const id of ["create", "newProject", "first"]) $(id).onclick = newProject;
$("use").onclick = () => {
  if (
    selected &&
    selected !== $("manage").value &&
    ($("source").value.trim() || $("task").value.trim())
  ) {
    if (
      !confirm(
        "Start a new project handoff? This clears the current chat and draft.",
      )
    )
      return;
    $("restart").click();
  }
  choose($("manage").value);
  $("extras").open = true;
  show("start");
};
$("erase").onclick = () => {
  const p = project($("manage").value);
  modal(
    "Delete " + p.name + "?",
    [
      el(
        "p",
        "This permanently removes its notes and history. Copies already shared are unaffected.",
      ),
    ],
    "Delete",
    async () => {
      await change((list) => {
        const i = list.findIndex((x) => x.id === p.id);
        if (i >= 0) list.splice(i, 1);
      });
      toast("Project deleted");
    },
  );
};
function edit(p, hint = {}, previous = null) {
  const body = document.createElement("textarea");
  body.rows = 4;
  body.required = true;
  body.maxLength = 1500;
  body.value = hint.text || "";
  const kind = document.createElement("select");
  for (const label of kinds) kind.add(new Option(label, label));
  kind.value = hint.kind || "Note";
  const replaces = document.createElement("select");
  replaces.add(new Option("Keep existing notes", ""));
  for (const n of p.notes.filter((n) => !n.retired))
    replaces.add(new Option(n.text.slice(0, 65), n.id));
  replaces.value = previous?.id || "";
  const origin = document.createElement("input");
  origin.maxLength = 90;
  origin.value = previous
    ? "User correction"
    : hint.origin
      ? (quick.input?.site || "Chat") +
        " · " +
        (hint.from
          ? "messages " + hint.from + "–" + hint.turn
          : "excerpt " + hint.turn) +
        " · " +
        hint.origin
      : "Manual";
  const fields = [
    field("Note", body),
    field("Type", kind),
    field("Source label", origin),
  ];
  if (previous && previous.text !== hint.text)
    fields.unshift(el("p", "Previously saved: " + previous.text));
  if (replaces.options.length > 1) {
    fields.push(field("Replaces", replaces));
    if (
      !previous &&
      hint.kind === "Decision" &&
      p.notes.some((n) => !n.retired && n.kind === "Decision")
    )
      fields.push(
        el(
          "p",
          "Changing an earlier choice? Select the decision above to move it into history.",
          "sub",
        ),
      );
  }
  fields.push(
    el("p", "Saved in " + p.name + ". Replaced notes move to history."),
  );
  modal(
    previous ? "Update note" : "Save to memory",
    fields,
    "Save note",
    async () => {
      const text = body.value.trim();
      if (!text) throw Error("Enter some text.");
      await change((list) => {
        const target = list.find((x) => x.id === p.id);
        if (!target) throw Error("Project no longer exists.");
        revision(
          target,
          { kind: kind.value, text, origin: origin.value.trim() || "Manual" },
          replaces.value,
        );
      });
      if (page === "review") reviewHints();
      toast(
        page === "review"
          ? "Saved. Review your draft before copying."
          : "Saved on this device",
      );
    },
  );
}
$("add").onclick = () => edit(project($("manage").value));
function card(n) {
  const box = el("article", "", "note");
  box.append(
    el("span", (n.pinned ? "★ " : "") + n.kind, "tag"),
    el("p", n.text),
  );
  return box;
}
function renderNotes() {
  const p = project($("manage").value);
  $("empty").hidden = !!p;
  $("records").hidden = !p;
  $("notes").replaceChildren();
  $("past").replaceChildren();
  if (!p) return;
  const active = p.notes.filter((n) => !n.retired);
  $("total").textContent =
    active.length + " active note" + (active.length === 1 ? "" : "s");
  $("history").hidden = p.notes.length === active.length;
  if (!active.length)
    $("notes").append(
      el("p", "Add a note or save a suggestion when reviewing a handoff."),
    );
  const query = norm($("find").value);
  $("find").hidden = !p.notes.length;
  for (const n of [...p.notes].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned),
  )) {
    if (query && !norm([n.text, n.kind, n.origin].join(" ")).includes(query))
      continue;
    const box = card(n),
      row = el("div", "", "row");
    box.append(
      el("small", n.origin + " · " + new Date(n.at).toLocaleDateString()),
    );
    const update = async (fn) =>
      change((list) => {
        const target = list.find((x) => x.id === p.id),
          item = target?.notes.find((x) => x.id === n.id);
        if (!item) throw Error("Note no longer available.");
        fn(target, item);
      });
    if (!n.retired)
      row.append(
        btn(n.pinned ? "Unpin" : "Pin", () =>
          update((_, item) => {
            item.pinned = !item.pinned;
          }),
        ),
        btn("Edit", () => edit(p, n, n)),
        btn("Retire", () =>
          update((_, item) => {
            item.retired = true;
          }),
        ),
      );
    else row.append(btn("Restore", () => update(restore)));
    row.append(
      btn(
        "Forget",
        () =>
          modal(
            "Forget this note?",
            [
              el(
                "p",
                "This removes this version permanently. Previous drafts and other versions are unchanged.",
              ),
            ],
            "Forget",
            () =>
              update((target, item) => {
                target.notes = target.notes.filter((x) => x.id !== item.id);
              }),
          ),
        "danger",
      ),
    );
    box.append(row);
    $(n.retired ? "past" : "notes").append(box);
  }
  if (query && !$("notes").childElementCount)
    $("notes").append(el("p", "No active notes match this search."));
}
let prepared = null;
function reviewHints() {
  const p = project(selected);
  $("suggestions").replaceChildren();
  const conflicts = $("conflicts");
  conflicts.replaceChildren();
  const stale =
    prepared?.conflicts.filter((c) =>
      p?.notes.some((n) => n.id === c.note.id && !n.retired),
    ) || [];
  conflicts.hidden = !stale.length;
  for (const change of stale) {
    const row = el("div", "", "projectMatch");
    const review = btn("Review change", () =>
      edit(p, { text: change.text, kind: change.note.kind }, change.note),
    );
    row.append(el("span", "Conflicting note left out"), review);
    conflicts.append(row);
  }
  const hints =
    prepared?.hints.filter(
      (h) =>
        !stale.some((c) => norm(c.text) === norm(h.text)) &&
        !p?.notes.some((n) => norm(n.text) === norm(h.text)),
    ) || [];
  $("saveBox").hidden = !p || !hints.length;
  if (!p) return;
  $("saveTitle").textContent = "Save to " + p.name + "?";
  for (const h of hints.slice(-5)) {
    const box = card(h);
    box.append(btn("+ Review & save", () => edit(p, h)));
    $("suggestions").append(box);
  }
}
function updateInput() {
  quick.sync();
  const len = $("source").value.length;
  $("counter").textContent = len
    ? len.toLocaleString() + " characters"
    : ".txt or .md";
  $("clear").hidden = !len;
  $("example").hidden = !!len;
  scope();
}
$("source").oninput = updateInput;
$("task").oninput = scope;
$("readFile").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  if (!/\.(txt|md|markdown)$/i.test(file.name) || file.size > 1024 * 1024)
    return toast("Choose a .txt or .md file up to 1 MB.");
  const selection = (await file.text()).trim();
  if (!selection) return toast("No text found.");
  receive({ selection });
};
$("example").onclick = () => {
  $("source").value =
    "User: We are building an offline study app.\nAssistant: How about a cloud database?\nUser: It must work without an internet connection.\nUser: We chose SQLite for the demo.\nAssistant: The schema is ready. The students table has a unique email column.\nUser: Write a test for duplicate email addresses.";
  updateInput();
  quick.sample();
  review();
};
$("clear").onclick = () => {
  $("source").value = "";
  updateInput();
  $("source").focus();
};
function setSize() {
  const length = $("draft").value.length;
  $("size").textContent =
    length.toLocaleString() +
    " chars · ~" +
    Math.ceil(length / 4).toLocaleString() +
    " tokens";
}
$("draft").oninput = () => {
  setSize();
  quick.resetCopy();
};
function review() {
  const p = project(selected),
    raw = $("source").value,
    task = $("task").value;
  if (!raw.trim() && !task.trim() && !p?.notes.some((n) => !n.retired)) {
    toast("Paste a conversation or enter your next request.");
    $("manual").open = true;
    $("source").focus();
    return;
  }
  const key = JSON.stringify([
    raw,
    quick.input?.site,
    task,
    selected,
    $("budget").value,
    p?.notes,
  ]);
  if (key === currentInput && $("draft").value.trim()) {
    show("review");
    return;
  }
  if (
    $("draft").value !== activeDraft &&
    !confirm("Replace your edited draft with a new handoff?")
  ) {
    $("budget").value = originalBudget;
    return;
  }
  cancelSummary();
  currentInput = key;
  originalBudget = $("budget").value;
  draftProject = selected;
  draftNotes = JSON.stringify(p?.notes || []);
  prepared = compose({
    text: redact(raw),
    messages: quick.input?.turns,
    request: redact(task),
    notes: p?.notes,
    limit: Number(originalBudget),
  });
  if (raw !== redact(raw) || task !== redact(task))
    prepared.skipped.unshift(
      "Possible credentials masked. Check for other private details.",
    );
  quick.describe(prepared, p);
  const reasons = prepared.skipped.filter(
    (reason) =>
      !prepared.conflicts.length ||
      !reason.includes("conflicts with saved notes"),
  );
  $("warnings").hidden = !reasons.length;
  const urgent = reasons.some((reason) =>
    /credential|speaker|one message|no source|exceeds|selected note/i.test(
      reason,
    ),
  );
  $("warnings").open = urgent;
  $("warningTitle").textContent = urgent
    ? "Check before copying"
    : reasons.some((reason) => /partial|omitted/i.test(reason))
      ? "Some text was shortened"
      : "Changes to this draft";
  $("warningText").textContent = reasons.join("\n");
  $("draft").value = activeDraft = prepared.draft;
  $("draft").placeholder = prepared.draft
    ? ""
    : "Choose Long or write your own context.";
  setSize();
  reviewHints();
  show("review");
  displayDetails();
}
$("prepare").onclick = review;
$("budget").onchange = review;
$("back").onclick = () => {
  $("manual").open = !!$("source").value;
  show("start");
};
$("restart").onclick = () => {
  $("source").value =
    $("task").value =
    $("draft").value =
    activeDraft =
    currentInput =
    draftProject =
      "";
  $("warningText").textContent = $("summary").textContent = "";
  $("evidence").replaceChildren();
  $("discard").click();
  prepared = null;
  quick.reset();
  choose("");
  updateInput();
  reviewHints();
  show("start");
};

async function copy(open) {
  if (!$("draft").value.trim()) return toast("Your draft is empty.");
  if (
    draftProject &&
    draftNotes !==
      JSON.stringify(
        (await getData()).find((p) => p.id === draftProject)?.notes,
      )
  ) {
    toast("Project memory changed. Review the updated draft, then copy again.");
    review();
    return;
  }
  try {
    await navigator.clipboard.writeText($("draft").value);
  } catch {
    $("draft").focus();
    $("draft").select();
    return toast("Press Ctrl+C or ⌘C to copy the selected draft.");
  }
  if (!open) return quick.copied(false);
  try {
    await chrome.tabs.create({ url: targets[$("destination").value] });
    quick.copied(true);
  } catch {
    quick.copied(false);
    toast("Copied. Open your destination manually.");
  }
}
$("copy").onclick = () => copy(false);
$("go").onclick = () => copy(true);
function receive({ selection }) {
  if (!selection) return;
  if (page === "start" && !$("source").value.trim() && !$("dialog").open) {
    $("manual").open = true;
    $("source").value = selection;
    updateInput();
  } else {
    incoming = selection;
    $("incoming").hidden = false;
  }
}
$("discard").onclick = () => {
  incoming = "";
  $("incoming").hidden = true;
};
$("append").onclick = () => {
  $("manual").open = true;
  $("source").value += ($("source").value ? "\n" : "") + incoming;
  $("discard").click();
  updateInput();
  show("start");
};
async function connect() {
  const { id: windowId } = await chrome.windows.getCurrent();
  const port = chrome.runtime.connect({ name: "panel" });
  port.onMessage.addListener(receive);
  port.onDisconnect.addListener(() => setTimeout(connect, 500));
  port.postMessage({ windowId });
}
window.addEventListener("unhandledrejection", (event) =>
  toast(
    event.reason?.message === "That note is already active."
      ? event.reason.message
      : "Could not complete that action. Check available local storage and retry.",
  ),
);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes[legacyKey] || changes[oldKey]) checkLegacy();
  if (!changes.projects) return;
  projects = changes.projects.newValue || [];
  if (draftProject && !project(draftProject)) {
    $("draft").value = activeDraft = currentInput = draftProject = "";
    $("warningText").textContent = $("summary").textContent = "";
    prepared = null;
    $("evidence").replaceChildren();
    $("suggestions").replaceChildren();
    handoff = "start";
    if (page === "review") show("start");
  }
  menus();
  if (page === "review") reviewHints();
});

// Keep the output editable. Changing the source or closing the panel cancels pending model work.
let job = null,
  beforeSummary = null,
  aiSupport = "unavailable";
function cancelSummary() {
  job?.abort();
  job = null;
  if ($("aiState")) $("aiState").textContent = "";
  refreshSummaryControl();
}
function refreshSummaryControl() {
  $("aiBar").hidden = aiSupport === "unavailable" || !prepared?.excerpts.length;
  $("shorten").textContent = job
    ? "Cancel"
    : beforeSummary !== null
      ? "Restore excerpts"
      : aiSupport === "downloadable"
        ? "Set up local AI"
        : "Summarize on device";
}
function displayDetails() {
  const list = $("evidence");
  list.replaceChildren();
  $("sources").hidden = !prepared.memory.length && !prepared.filtered;
  $("sources").querySelector("summary").textContent = prepared.filtered
    ? "Project notes · " + prepared.used + " included"
    : "Included project notes";
  if (prepared.filtered)
    list.append(
      el(
        "p",
        prepared.filtered +
          " other note" +
          (prepared.filtered === 1 ? "" : "s") +
          " did not match this task. Pin a note to prioritize it.",
        "sub",
      ),
    );
  $("sources").open = false;
  for (const note of prepared.memory) {
    const box = card({
      ...note,
      text: note.line.slice(note.line.indexOf("·") + 2),
    });
    box.append(
      el(
        "small",
        (note.origin || "Manual") +
          " · " +
          new Date(note.at).toLocaleDateString(),
      ),
    );
    list.append(box);
  }
  beforeSummary = null;
  $("aiState").textContent = "";
  refreshSummaryControl();
}
$("shorten").onclick = async () => {
  if (job) {
    cancelSummary();
    $("aiState").textContent = "Cancelled";
    refreshSummaryControl();
    return;
  }
  if (beforeSummary !== null) {
    if (
      $("draft").value !== activeDraft &&
      !confirm("Replace your edits with the original excerpts?")
    )
      return;
    quick.resetCopy();
    $("draft").value = activeDraft = beforeSummary;
    beforeSummary = null;
    $("aiState").textContent = "";
    setSize();
    refreshSummaryControl();
    return;
  }
  if (
    aiSupport === "downloadable" &&
    !confirm(
      "Chrome needs to download its on-device AI model. This can use several GB of data and disk space. Continue?",
    )
  )
    return;
  const source = prepared,
    previous = $("draft").value;
  if (previous !== source.draft) {
    toast("Use an unedited draft to summarize the excerpts.");
    return;
  }
  job = new AbortController();
  const controller = job;
  refreshSummaryControl();
  $("aiState").textContent = "Working locally…";
  try {
    const result = await localSummary(source, controller.signal, (percent) => {
      if (job === controller)
        $("aiState").textContent = "Downloading " + percent + "%";
    });
    if (controller.signal.aborted || source !== prepared) return;
    if (previous !== $("draft").value) {
      $("aiState").textContent = "Your edits were kept.";
      return;
    }
    if (result.length > Number($("budget").value))
      throw Error("Summary too long");
    quick.resetCopy();
    beforeSummary = previous;
    $("draft").value = activeDraft = redact(result);
    setSize();
    aiSupport = "available";
    $("aiState").textContent = "Verify details before sharing.";
  } catch {
    if (!controller.signal.aborted)
      $("aiState").textContent = "Could not summarize. Excerpts kept.";
  } finally {
    if (job === controller) job = null;
    refreshSummaryControl();
  }
};

$("rename").onclick = () => {
  const p = project($("manage").value);
  const input = document.createElement("input");
  input.value = p.name;
  input.maxLength = 64;
  input.required = true;
  modal(
    "Rename project",
    [field("Project name", input)],
    "Rename",
    async () => {
      const name = input.value.trim();
      if (!name) throw Error("Enter a name.");
      await change((list) => {
        if (
          list.some(
            (other) => other.id !== p.id && norm(other.name) === norm(name),
          )
        )
          throw Error("That name is already in use.");
        list.find((other) => other.id === p.id).name = name;
      });
      toast("Project renamed");
    },
  );
};
$("export").onclick = () => {
  const p = project($("manage").value);
  if (!p.notes.some((n) => !n.retired))
    return toast("Add an active note before exporting.");
  const url = URL.createObjectURL(
    new Blob([projectBackup(p)], { type: "application/json" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download =
    (p.name.replace(/[^a-z0-9_-]/gi, "-") || "project") + ".bridge.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
function reviewImport(choices, legacy) {
  if (!choices.length) {
    toast("No usable summaries found.");
    return;
  }
  const picker = document.createElement("select"),
    name = document.createElement("input");
  name.maxLength = 64;
  name.required = true;
  choices.forEach((choice, i) =>
    picker.add(new Option(choice.name, String(i))),
  );
  const checklist = el("div", "");
  function refresh() {
    const choice = choices[picker.selectedIndex];
    name.value = choice.name;
    checklist.replaceChildren();
    choice.notes.forEach((note, index) => {
      const label = el("label", "", "check");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = index;
      box.checked = !legacy;
      label.append(box, el("span", note.kind + " · " + note.text));
      checklist.append(label);
    });
  }
  picker.onchange = refresh;
  refresh();
  const fields = [
    field("New project", name),
    el(
      "p",
      legacy
        ? "Choose summary items to keep. Raw conversations and keys stay out of the new project."
        : "Choose active notes to restore as a separate project.",
    ),
    checklist,
  ];
  if (legacy) fields.unshift(field("Saved v1 conversation", picker));
  modal(
    legacy ? "Review v1 summary" : "Restore backup",
    fields,
    "Import",
    async () => {
      const selected = [...checklist.querySelectorAll("input:checked")].map(
        (box) => choices[picker.selectedIndex].notes[Number(box.value)],
      );
      if (!name.value.trim() || !selected.length)
        throw Error("Enter a project name and select at least one item.");
      const imported = importProject(name.value.trim(), selected);
      await change((list) => {
        if (list.some((p) => norm(p.name) === norm(imported.name)))
          throw Error("Choose a different name to keep projects separate.");
        list.push(imported);
      });
      $("manage").value = imported.id;
      $("find").value = "";
      renderNotes();
      toast("Imported " + selected.length + " notes into " + imported.name);
    },
  );
}
$("importProject").onclick = () => $("backup").click();
$("backup").onchange = async () => {
  const file = $("backup").files[0];
  $("backup").value = "";
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) return toast("Choose a backup under 8 MB.");
  try {
    reviewImport([readBackup(await file.text())], false);
  } catch {
    toast("Invalid backup. Select a Context Bridge project JSON file.");
  }
};
async function checkLegacy() {
  const bytes = await chrome.storage.local.getBytesInUse([legacyKey, oldKey]);
  $("legacy").hidden = !bytes;
  $("importLegacy").hidden =
    !(await chrome.storage.local.getBytesInUse(legacyKey));
}
$("importLegacy").onclick = async () => {
  const choices = legacyOptions(
    (await chrome.storage.local.get(legacyKey))[legacyKey],
  );
  reviewImport(choices, true);
};
$("clearLegacy").onclick = () =>
  modal(
    "Clear old v1 data?",
    [
      el(
        "p",
        "This permanently removes all original v1 summaries, transcripts and the saved Groq key in this profile. Your v2 projects stay intact. Import the notes you want to keep first.",
      ),
    ],
    "Clear v1 data",
    async () => {
      await chrome.storage.local.remove([legacyKey, oldKey]);
      await checkLegacy();
      toast("Old data removed");
    },
  );

const quick = installCapture({
  ready: () => page === "start" && !$("dialog").open,
  received: () => {
    updateInput();
    review();
  },
});
projects = await getData();
menus();
updateInput();
connect();
capability().then((result) => {
  aiSupport = result;
  refreshSummaryControl();
});
