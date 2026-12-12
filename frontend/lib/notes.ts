// Small helpers for the notes box. Kept apart from the component so they can be tested.

// The name a downloaded note gets: the file's own name for note files ("companies/acme.md" -> "acme.md"),
// "<company>.md" for notes the agent saved. Only letters, digits, spaces, dots, dashes and underscores.
export function noteFileName(source: { path: string } | { company: string }): string {
  const raw = "path" in source ? source.path.split("/").pop() || "note.md" : `${source.company.trim() || "note"}.md`;
  const safe = raw.replace(/[^\p{L}\p{N} ._-]+/gu, "-").replace(/\s*-[\s-]*/g, "-").trim();
  const name = safe.replace(/^[-. ]+/, "") || "note.md";
  return name.toLowerCase().endsWith(".md") ? name : `${name}.md`;
}

// Builds the file in the browser and saves it. Nothing is sent to the server.
export function downloadMarkdown(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
