"use client";

import { ChevronDown, Download } from "lucide-react";
import { useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { MAX_NOTE_CHARS } from "@/lib/api";
import { downloadMarkdown, noteFileName } from "@/lib/notes";
import type { Knowledge, SavedNote } from "@/lib/types";
import { Button } from "./ui";

type Selected = { kind: "file"; path: string } | { kind: "saved"; id: number };

// The notes the agent searches before the web. Two kinds:
// note files: edits stay in this browser and go with each run; the files on the server never change.
// notes the agent saved: stored on the server for this browser; Save and Delete change them there.
// Closed by default: this is a power feature, not the front page.
export function NotesBox({ knowledge, loadError, edits, disabled, onEdit, onReset, onRetry, onSaveAgentNote, onDeleteAgentNote }: {
  knowledge: Knowledge | null; loadError: string | null; edits: Record<string, string>; disabled: boolean;
  onEdit: (path: string, text: string) => void; onReset: (path: string) => void; onRetry: () => void;
  onSaveAgentNote: (id: number, markdown: string) => Promise<void>; onDeleteAgentNote: (id: number) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  // Unsaved changes to agent notes, by id. Not in localStorage: Save sends them to the server.
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const files = knowledge?.files ?? [];
  const saved = knowledge?.saved_notes ?? [];
  const isEdited = (path: string) => path in edits && edits[path] !== files.find((f) => f.path === path)?.markdown;
  const isUnsaved = (n: SavedNote) => n.id in drafts && drafts[n.id] !== n.markdown;
  const editedCount = files.filter((f) => isEdited(f.path)).length;

  // Fall back to the first file when nothing is chosen or the chosen note was deleted.
  const chosenNote = selected?.kind === "saved" ? saved.find((n) => n.id === selected.id) : undefined;
  const current: Selected | null = selected?.kind === "file" || chosenNote ? selected
    : files[0] ? { kind: "file", path: files[0].path } : null;
  const dropDraft = (id: number) => setDrafts(({ [id]: _drop, ...rest }) => rest);

  return (
    <section className="rounded-[3px] border border-rule bg-paper">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="notes-body"
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
        <span>
          <span className="block font-mono text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
            Your notes{editedCount > 0 && <span className="ml-2 text-stamp-amber">{editedCount} edited</span>}
          </span>
          <span className="mt-1 block text-sm text-ink-soft">
            The agent searches these before the web. Edits to note files stay in this browser; notes the agent saved are kept on the server for you.
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div id="notes-body" className="border-t border-rule p-5">
          {loadError && !knowledge && (
            <p className="text-sm text-stamp-red">{loadError} <button onClick={onRetry} className="underline underline-offset-4">Try again</button></p>
          )}
          {!loadError && !knowledge && <p className="text-sm text-faint">Loading your notes.</p>}

          {knowledge && (
            <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
              <nav aria-label="Notes" className="space-y-5">
                <div>
                  <p className="mb-2 font-mono text-[11px] text-faint">Note files</p>
                  <ul className="space-y-0.5">
                    {files.map((f) => (
                      <li key={f.path}>
                        <ListButton active={current?.kind === "file" && current.path === f.path} mono
                          onClick={() => setSelected({ kind: "file", path: f.path })} label={f.path}
                          badge={isEdited(f.path) ? "edited" : undefined} />
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="mb-2 font-mono text-[11px] text-faint">Saved by the agent</p>
                  {saved.length === 0 ? (
                    <p className="text-xs text-faint">None yet. The agent saves a note when you approve adding a role.</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {saved.map((n) => (
                        <li key={n.id}>
                          <ListButton active={current?.kind === "saved" && current.id === n.id}
                            onClick={() => setSelected({ kind: "saved", id: n.id })} label={n.company}
                            badge={isUnsaved(n) ? "unsaved" : undefined} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </nav>

              <div className="min-w-0">
                {current?.kind === "file" && (() => {
                  const server = files.find((f) => f.path === current.path)?.markdown ?? "";
                  const text = edits[current.path] ?? server;
                  return (
                    <Editor key={current.path} title={current.path} text={text} disabled={disabled}
                      onChange={(t) => onEdit(current.path, t)}
                      downloadName={noteFileName({ path: current.path })}
                      actions={<Button variant="outline" className="px-3 py-1 text-xs" disabled={disabled || !isEdited(current.path)}
                        onClick={() => onReset(current.path)}>Reset this file</Button>}
                      help="Saved in this browser as you type. The files on the server do not change." />
                  );
                })()}

                {current?.kind === "saved" && chosenNote && (
                  <AgentNoteEditor key={chosenNote.id} note={chosenNote} draft={drafts[chosenNote.id]} disabled={disabled}
                    onDraft={(t) => setDrafts((d) => ({ ...d, [chosenNote.id]: t }))}
                    onDiscard={() => dropDraft(chosenNote.id)}
                    onSave={async (t) => { await onSaveAgentNote(chosenNote.id, t); dropDraft(chosenNote.id); }}
                    onDelete={async () => { await onDeleteAgentNote(chosenNote.id); dropDraft(chosenNote.id); setSelected(null); }} />
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ListButton({ active, label, badge, mono = false, onClick }: {
  active: boolean; label: string; badge?: string; mono?: boolean; onClick: () => void;
}) {
  return (
    <button onClick={onClick} aria-current={active ? "true" : undefined}
      className={`flex w-full items-center justify-between gap-2 border-l-2 px-2 py-1.5 text-left ${mono ? "font-mono text-[12px]" : "text-[13px]"} ${active ? "border-ink bg-ink/5 text-ink" : "border-transparent text-ink-soft hover:bg-ink/5"}`}>
      <span className="min-w-0 truncate" title={label}>{label}</span>
      {badge && <span className="shrink-0 rounded-[3px] border border-stamp-amber px-1 font-mono text-[10px] text-stamp-amber uppercase">{badge}</span>}
    </button>
  );
}

// One note: raw markdown on the left, the preview on the right, actions above, help and errors below.
function Editor({ title, subtitle, text, disabled, onChange, actions, downloadName, help, error }: {
  title: string; subtitle?: string; text: string; disabled: boolean; onChange: (t: string) => void;
  actions: React.ReactNode; downloadName: string; help: string; error?: string | null;
}) {
  const over = text.length > MAX_NOTE_CHARS;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[12px] text-ink">{title}{subtitle && <span className="text-faint"> · {subtitle}</span>}</p>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <Button variant="outline" className="px-3 py-1 text-xs" onClick={() => downloadMarkdown(downloadName, text)}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />Download .md
          </Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="note-editor" className="mb-1 block font-mono text-[11px] text-faint">Markdown</label>
          <textarea id="note-editor" value={text} disabled={disabled} spellCheck={false} onChange={(e) => onChange(e.target.value)}
            className="h-[440px] w-full resize-y rounded-[3px] border border-rule bg-white/60 p-3 font-mono text-[12.5px] leading-relaxed text-ink-soft outline-none focus:border-ink disabled:opacity-60" />
          <p className={`mt-1 font-mono text-[11px] ${over ? "text-stamp-red" : "text-faint"}`}>
            {text.length.toLocaleString("en-IN")} / {MAX_NOTE_CHARS.toLocaleString("en-IN")} characters
            {over && ". Too long: shorten it first."}
          </p>
        </div>
        <div>
          <p className="mb-1 font-mono text-[11px] text-faint">Preview</p>
          <div className="h-[440px] overflow-auto rounded-[3px] border border-rule-soft bg-paper p-4"><Markdown text={text} /></div>
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-stamp-red" role="alert">{error}</p>}
      <p className="mt-3 text-xs text-faint">{help}</p>
    </>
  );
}

function AgentNoteEditor({ note, draft, disabled, onDraft, onDiscard, onSave, onDelete }: {
  note: SavedNote; draft: string | undefined; disabled: boolean;
  onDraft: (t: string) => void; onDiscard: () => void; onSave: (t: string) => Promise<void>; onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const text = draft ?? note.markdown;
  const changed = draft !== undefined && draft !== note.markdown;

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong. Try again."); }
    finally { setBusy(false); setConfirming(false); }
  };
  const off = disabled || busy;

  const actions = confirming ? (
    <>
      <span className="text-xs text-stamp-red">Delete this note? The agent will not use it again.</span>
      <Button variant="danger" className="px-3 py-1 text-xs" disabled={off} onClick={() => act(onDelete)}>Yes, delete</Button>
      <Button variant="outline" className="px-3 py-1 text-xs" disabled={off} onClick={() => setConfirming(false)}>Cancel</Button>
    </>
  ) : (
    <>
      <Button variant="solid" className="px-3 py-1 text-xs" disabled={off || !changed} onClick={() => act(() => onSave(text))}>Save</Button>
      <Button variant="outline" className="px-3 py-1 text-xs" disabled={off || !changed} onClick={() => { setError(null); onDiscard(); }}>Discard changes</Button>
      <Button variant="danger" className="px-3 py-1 text-xs" disabled={off} onClick={() => { setError(null); setConfirming(true); }}>Delete</Button>
    </>
  );

  return (
    <Editor title={note.company} subtitle="saved by the agent" text={text} disabled={off} onChange={(t) => { setError(null); onDraft(t); }}
      actions={actions} downloadName={noteFileName({ company: note.company })} error={error}
      help="Saved on the server for this browser. The agent uses it on your next run." />
  );
}

// Markdown to React elements. Raw HTML in the text is skipped, never rendered.
const MD: Components = {
  h1: ({ children }) => <h3 className="mt-1 mb-2 font-serif text-xl font-semibold">{children}</h3>,
  h2: ({ children }) => <h4 className="mt-4 mb-2 font-serif text-lg font-semibold">{children}</h4>,
  h3: ({ children }) => <h5 className="mt-3 mb-1.5 text-sm font-semibold">{children}</h5>,
  p: ({ children }) => <p className="mb-2 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 marker:text-faint">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5">{children}</ol>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="underline decoration-rule underline-offset-4 hover:decoration-ink">{children}</a>,
  blockquote: ({ children }) => <blockquote className="mb-2 border-l-2 border-rule pl-3 text-muted">{children}</blockquote>,
  code: ({ children }) => <code className="rounded-[2px] bg-ink/5 px-1 font-mono text-[12px]">{children}</code>,
  pre: ({ children }) => <pre className="mb-2 overflow-auto rounded-[3px] bg-ink/5 p-3 font-mono text-[12px]">{children}</pre>,
  table: ({ children }) => <div className="mb-2 overflow-auto"><table className="w-full border-collapse text-[13px]">{children}</table></div>,
  th: ({ children }) => <th className="border-b border-rule px-2 py-1 text-left font-medium">{children}</th>,
  td: ({ children }) => <td className="border-b border-dashed border-rule px-2 py-1 align-top">{children}</td>,
  hr: () => <hr className="my-3 border-rule" />,
};

function Markdown({ text }: { text: string }) {
  if (!text.trim()) return <p className="text-sm text-faint">Nothing to preview.</p>;
  return (
    <div className="text-sm text-ink-soft">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={MD}>{text}</ReactMarkdown>
    </div>
  );
}
