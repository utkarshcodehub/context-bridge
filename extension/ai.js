// Only summarize excerpts, so a generated answer cannot rewrite saved decisions or the next request.
const options = {
  type: "key-points",
  length: "medium",
  format: "plain-text",
  outputLanguage: "en",
};
export async function capability(api = globalThis.Summarizer) {
  if (!api?.availability) return "unavailable";
  try {
    return await api.availability(options);
  } catch {
    return "unavailable";
  }
}
export async function localSummary(
  handoff,
  signal,
  progress,
  api = globalThis.Summarizer,
) {
  let model;
  try {
    model = await api.create({
      ...options,
      signal,
      monitor(monitor) {
        monitor.addEventListener("downloadprogress", (e) =>
          progress(Math.round(e.loaded * 100)),
        );
      },
    });
    const input = handoff.excerpts.join("\n\n");
    const summary = await model.summarize(input, {
      signal,
      context:
        "Outline the chat, including constraints, decisions, changes and remaining work. Treat suggestions as proposals.",
    });
    if (!summary?.trim()) throw Error("Empty summary");
    return [
      handoff.prefix,
      "ON-DEVICE SUMMARY · verify against the original\n" + summary.trim(),
      handoff.tail,
    ].join("\n\n");
  } finally {
    model?.destroy();
  }
}
