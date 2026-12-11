"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { MAX_NOTE_CHARS } from "@/lib/api";
import type { Knowledge } from "@/lib/types";
import { Button } from "./ui";

type Selected = { kind: "file"; path: string } | { kind: "saved"; index: number };

// The notes the agent searches before the web. Edits stay in this browser and go with each run;
// the files on the server never change. Closed by default: this is a power feature, not the front page.
export function NotesBox({ knowledge, loadError, edits, disabled, onEdit, onReset, onRetry }: {
  knowledge: Knowledge | null; loadError: string | null; edits: Record<string, string>; disabled: boolean;
  onEdit: (path: string, text: string) => void; onReset: (path: string) => void; onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  const files = knowledge?.files ?? [];
  const saved = knowledge?.saved_notes ?? [];
  const isEdited = (path: string) => path in edits && edits[path] !== files.find((f) => f.path === path)?.markdown;
  const editedCount = files.filter((f) => isEdited(f.path)).length;
  const current: Selected | null = selected ?? (files[0] ? { kind: "file", path: files[0].path } : null);

  return (
    <section className="rounded-[3px] border border-rule bg-paper">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="notes-body"
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
        <span>
          <span className="block font-mono text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
            Your notes{editedCount > 0 && <span className="ml-2 text-stamp-amber">{editedCount} edited</span>}
          </span>
          <span className="mt-1 block text-sm text-ink-soft">
            The agent searches these before the web. Your edits stay in this browser and are sent with each run.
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
              <nav aria-label="Note files" className="space-y-5">
                <div>
                  <p className="mb-2 font-mono text-[11px] text-faint">Note files</p>
                  <ul className="space-y-0.5">
                    {files.map((f) => {
                      const active = current?.kind === "file" && current.path === f.path;
                      return (
                        <li key={f.path}>
                          <button onClick={() => setSelected({ kind: "file", path: f.path })} aria-current={active ? "true" : undefined}
                            className={`flex w-full items-center justify-between gap-2 border-l-2 px-2 py-1.5 text-left font-mono text-[12px] ${active ? "border-ink bg-ink/5 text-ink" : "border-transparent text-ink-soft hover:bg-ink/5"}`}>
                            <span className="min-w-0 truncate" title={f.path}>{f.path}</span>
                            {isEdited(f.path) && <span className="shrink-0 rounded-[3px] border border-stamp-amber px-1 text-[10px] text-stamp-amber uppercase">edited</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div>
                  <p className="mb-2 font-mono text-[11px] text-faint">Saved by the agent</p>
                  {saved.length === 0 ? (
                    <p className="text-xs text-faint">None yet. The agent saves a note when you approve adding a role.</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {saved.map((n, i) => {
                        const active = current?.kind === "saved" && current.index === i;
                        return (
                          <li key={`${i}-${n.company}`}>
                            <button onClick={() => setSelected({ kind: "saved", index: i })} aria-current={active ? "true" : undefined}
                              className={`w-full truncate border-l-2 px-2 py-1.5 text-left text-[13px] ${active ? "border-ink bg-ink/5" : "border-transparent text-ink-soft hover:bg-ink/5"}`}>
                              {n.company}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </nav>

              <div className="min-w-0">
                {current?.kind === "file" && (() => {
                  const server = files.find((f) => f.path === current.path)?.markdown ?? "";
                  const text = edits[current.path] ?? server;
                  const over = text.length > MAX_NOTE_CHARS;
                  return (
                    <>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="font-mono text-[12px] text-ink">{current.path}</p>
                        <Button variant="outline" className="px-3 py-1 text-xs" disabled={disabled || !isEdited(current.path)}
                          onClick={() => onReset(current.path)}>Reset this file</Button>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <label htmlFor="note-editor" className="mb-1 block font-mono text-[11px] text-faint">Markdown</label>
                          <textarea id="note-editor" value={text} disabled={disabled} spellCheck={false}
                            onChange={(e) => onEdit(current.path, e.target.value)}
                            className="h-[440px] w-full resize-y rounded-[3px] border border-rule bg-white/60 p-3 font-mono text-[12.5px] leading-relaxed text-ink-soft outline-none focus:border-ink disabled:opacity-60" />
                          <p className={`mt-1 font-mono text-[11px] ${over ? "text-stamp-red" : "text-faint"}`}>
                            {text.length.toLocaleString("en-IN")} / {MAX_NOTE_CHARS.toLocaleString("en-IN")} characters
                            {over && ". Too long to send: shorten it or reset the file."}
                          </p>
                        </div>
                        <div>
                          <p className="mb-1 font-mono text-[11px] text-faint">Preview</p>
                          <div className="h-[440px] overflow-auto rounded-[3px] border border-rule-soft bg-paper p-4">
                            <Markdown text={text} />
                          </div>
                        </div>
                      </div>
                      <p className="mt-3 text-xs text-faint">Saved in this browser as you type. The files on the server do not change.</p>
                    </>
                  );
                })()}

                {current?.kind === "saved" && saved[current.index] && (
                  <>
                    <p className="mb-3 font-mono text-[12px] text-ink">
                      {saved[current.index].company} <span className="text-faint">· saved by the agent, read only</span>
                    </p>
                    <div className="max-h-[480px] overflow-auto rounded-[3px] border border-rule-soft bg-paper p-4">
                      <Markdown text={saved[current.index].markdown} />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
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
