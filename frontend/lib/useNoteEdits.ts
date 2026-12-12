"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { deleteNote, getKnowledge, updateNote } from "./api";
import type { Knowledge } from "./types";

const NOTES_KEY = "placement-copilot-note-edits";

// Browser storage can be missing or throw (private mode, blocked storage). The app works without it.
function loadEdits(): Record<string, string> {
  try { const raw = localStorage.getItem(NOTES_KEY); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
function saveEdits(edits: Record<string, string>) {
  try { localStorage.setItem(NOTES_KEY, JSON.stringify(edits)); } catch { /* not saved */ }
}

// The note files from the server, and this browser's edits to them. The server files never change:
// edits are kept per path in localStorage and only the changed files are sent with a run.
export function useNoteEdits() {
  const [knowledge, setKnowledge] = useState<Knowledge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});

  // Returns the request, so Save and Delete can wait for the fresh list before updating the screen.
  const reload = useCallback(() => {
    setError(null);
    return getKnowledge().then((k) => {
      setKnowledge(k);
      // Drop edits for files that no longer exist on the server: they could never be sent.
      setEdits((prev) => {
        const known = new Set(k.files.map((f) => f.path));
        const kept = Object.fromEntries(Object.entries(prev).filter(([p]) => known.has(p)));
        if (Object.keys(kept).length !== Object.keys(prev).length) saveEdits(kept);
        return kept;
      });
    }).catch(() => setError("Could not load your notes. If the server was asleep, it takes about a minute to wake up."));
  }, []);

  useEffect(() => {
    setEdits(loadEdits());
    reload();
  }, [reload]);

  // Only files that differ from the server copy are sent.
  const changed = useMemo(() => {
    const server = new Map((knowledge?.files ?? []).map((f) => [f.path, f.markdown]));
    return Object.fromEntries(Object.entries(edits).filter(([p, t]) => server.get(p) !== t));
  }, [edits, knowledge]);

  const edit = (path: string, text: string) => {
    setEdits((prev) => {
      const server = knowledge?.files.find((f) => f.path === path)?.markdown;
      const next = { ...prev };
      if (text === server) delete next[path]; else next[path] = text;
      saveEdits(next);
      return next;
    });
  };
  const reset = (path: string) => {
    setEdits((prev) => { const { [path]: _drop, ...next } = prev; saveEdits(next); return next; });
  };

  // Notes the agent saved live on the server (per browser), not in localStorage.
  // Both throw with the server's message, which the notes box shows next to the editor.
  const saveAgentNote = async (id: number, markdown: string) => { await updateNote(id, markdown); await reload(); };
  const deleteAgentNote = async (id: number) => { await deleteNote(id); await reload(); };

  return { knowledge, error, edits, changed, edit, reset, reload, saveAgentNote, deleteAgentNote };
}
