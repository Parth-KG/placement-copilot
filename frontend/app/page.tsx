"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApprovalCard } from "@/components/Approval";
import { NotesBox } from "@/components/Notes";
import { ProfileCard } from "@/components/Profile";
import { ConflictsCard, EligibilityCard, FitCard, KnowledgeCard, NoticeCard, ResearchCard } from "@/components/Results";
import { Summary } from "@/components/Summary";
import { Timeline } from "@/components/Timeline";
import { TrackerPanel } from "@/components/Tracker";
import { Button } from "@/components/ui";
import { Verdict } from "@/components/Verdict";
import { MAX_NOTE_CHARS, MAX_NOTICE_CHARS, decide, getDemoProfile, getKnowledge, listTracker, startRun, stopRun } from "@/lib/api";
import { SAMPLES } from "@/lib/samples";
import type { AgentEvent, Application, Knowledge, Profile } from "@/lib/types";
import { deriveView } from "@/lib/view";

const PROFILE_KEY = "placement-copilot-profile";
const NOTES_KEY = "placement-copilot-note-edits";

// Browser storage can be missing or throw (private mode, blocked storage). The app works without it.
function loadSaved(): Profile | null {
  try { const raw = localStorage.getItem(PROFILE_KEY); return raw ? (JSON.parse(raw) as Profile) : null; } catch { return null; }
}
function save(p: Profile | null) {
  try { if (p) localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); else localStorage.removeItem(PROFILE_KEY); } catch { /* not saved */ }
}

function loadNoteEdits(): Record<string, string> {
  try { const raw = localStorage.getItem(NOTES_KEY); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
function saveNoteEdits(edits: Record<string, string>) {
  try { localStorage.setItem(NOTES_KEY, JSON.stringify(edits)); } catch { /* not saved */ }
}

export default function Home() {
  const [notice, setNotice] = useState(SAMPLES[0].text);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [apps, setApps] = useState<Application[]>([]);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [demoProfile, setDemoProfile] = useState<Profile | null>(null);
  const [ownProfile, setOwnProfile] = useState<Profile | null>(null);
  const [today, setToday] = useState("");
  const [knowledge, setKnowledge] = useState<Knowledge | null>(null);
  const [knowledgeError, setKnowledgeError] = useState<string | null>(null);
  const [noteEdits, setNoteEdits] = useState<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);
  // A new run replaces the old results only when its first event arrives, so a request the
  // server refuses (bad profile, note too long) keeps the last results on screen.
  const freshRef = useRef(false);

  const view = useMemo(() => deriveView(events), [events]);
  const onEvent = useCallback((e: AgentEvent) => {
    if (freshRef.current) { freshRef.current = false; setEvents([e]); return; }
    setEvents((prev) => [...prev, e]);
  }, []);
  const profile = ownProfile ?? demoProfile;

  const refreshTracker = useCallback(() => {
    listTracker().then((a) => { setApps(a); setTrackerError(null); })
      .catch(() => setTrackerError("Could not reach the server. If it was asleep, it takes about a minute to wake up."));
    getDemoProfile().then(setDemoProfile).catch(() => undefined);
  }, []);

  const loadKnowledge = useCallback(() => {
    setKnowledgeError(null);
    getKnowledge().then((k) => {
      setKnowledge(k);
      // Drop edits for files that no longer exist on the server: they could never be sent.
      setNoteEdits((prev) => {
        const known = new Set(k.files.map((f) => f.path));
        const kept = Object.fromEntries(Object.entries(prev).filter(([p]) => known.has(p)));
        if (Object.keys(kept).length !== Object.keys(prev).length) saveNoteEdits(kept);
        return kept;
      });
    }).catch(() => setKnowledgeError("Could not load your notes. If the server was asleep, it takes about a minute to wake up."));
  }, []);

  useEffect(() => {
    refreshTracker();
    setNoteEdits(loadNoteEdits());
    loadKnowledge();
    setOwnProfile(loadSaved());
    setToday(new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
  }, [refreshTracker, loadKnowledge]);

  // Only files that differ from the server copy are sent.
  const changedNotes = useMemo(() => {
    const server = new Map((knowledge?.files ?? []).map((f) => [f.path, f.markdown]));
    return Object.fromEntries(Object.entries(noteEdits).filter(([p, t]) => server.get(p) !== t));
  }, [noteEdits, knowledge]);

  const editNote = (path: string, text: string) => {
    setNoteEdits((prev) => {
      const server = knowledge?.files.find((f) => f.path === path)?.markdown;
      const next = { ...prev };
      if (text === server) delete next[path]; else next[path] = text;
      saveNoteEdits(next);
      return next;
    });
  };
  const resetNote = (path: string) => {
    setNoteEdits((prev) => { const { [path]: _drop, ...next } = prev; saveNoteEdits(next); return next; });
  };

  // Runs one streaming request (a new run or an approval) with loading, error and abort handling.
  async function stream(request: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setRequestError(null);
    try {
      await request(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) setRequestError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setRunning(false);
      refreshTracker();
      loadKnowledge();
    }
  }

  const run = () => {
    const tooLongNotes = Object.entries(changedNotes).filter(([, t]) => t.length > MAX_NOTE_CHARS).map(([p]) => p);
    if (tooLongNotes.length) {
      setRequestError(`Note too long (limit ${MAX_NOTE_CHARS.toLocaleString("en-IN")} characters): ${tooLongNotes.join(", ")}. Shorten it or reset it in Your notes.`);
      return;
    }
    freshRef.current = true;
    // Without a profile of their own, the server uses its demo profile.
    stream((signal) => startRun(notice, ownProfile, changedNotes, onEvent, signal));
  };

  // Works while streaming and while the run is paused for a sign-off.
  const stop = () => {
    abortRef.current?.abort();
    if (view.runId) stopRun(view.runId);
    onEvent({ type: "done", status: "cancelled" });
  };

  const onDecide = (approved: boolean) => {
    if (!view.pending) return;
    const id = view.pending.action_id;
    stream((signal) => decide(id, approved, onEvent, signal));
  };

  const tooLong = notice.length > MAX_NOTICE_CHARS;
  const live = running || !!view.pending;

  return (
    <main className="mx-auto max-w-[1200px] px-5 pt-8 pb-16 sm:px-8">
      <header className="mb-8">
        <div className="flex items-baseline justify-between gap-4 border-b-2 border-ink pb-2">
          <p className="font-serif text-2xl font-bold tracking-tight">Placement Copilot</p>
          <p className="font-mono text-[11px] text-muted">{today}</p>
        </div>
        <p className="border-b border-ink py-1.5 font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
          Campus notices, read for you
        </p>
        <h1 className="mt-6 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">Paste a notice. Get a decision.</h1>
        <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-pretty text-ink-soft">
          It reads the notice, checks your eligibility with fixed rules, looks up the company and your own notes,
          scores the fit, and flags bonds and date clashes. Nothing goes into your tracker until you sign off.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <section className="relative rounded-[3px] border border-rule bg-paper p-5 pt-6">
            <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-[#7d1f19] bg-stamp-red shadow-[0_2px_3px_rgb(29_27_23/0.3)]" />
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-[11px] text-faint">Try a sample:</span>
              {SAMPLES.map((s) => (
                <button key={s.label} onClick={() => setNotice(s.text)} disabled={live}
                  className={`rounded-[3px] border px-3 py-1 text-xs transition-colors disabled:opacity-40 ${notice === s.text ? "border-ink bg-ink text-paper" : "border-rule hover:border-ink"}`}>
                  {s.label}
                </button>
              ))}
            </div>
            <label htmlFor="notice" className="sr-only">Placement notice text</label>
            <textarea id="notice" value={notice} onChange={(e) => setNotice(e.target.value)} disabled={live} rows={10}
              placeholder="Paste the notice here, from the mail, PDF or WhatsApp forward"
              className="w-full resize-y rounded-[3px] border border-rule-soft bg-white/50 p-4 font-mono text-[13px] leading-relaxed text-ink-soft outline-none focus:border-ink disabled:opacity-70" />
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className={`font-mono text-[11px] ${tooLong ? "text-stamp-red" : "text-faint"}`}>
                {notice.length.toLocaleString("en-IN")} / {MAX_NOTICE_CHARS.toLocaleString("en-IN")} characters
              </span>
              {live
                ? <Button variant="danger" onClick={stop}>Stop</Button>
                : <Button variant="solid" onClick={run} disabled={!notice.trim() || tooLong}>Read this notice</Button>}
            </div>
          </section>

          {view.warning && (
            <section className="rise rounded-[3px] border-2 border-stamp-red bg-paper p-4 text-sm" role="alert">
              <p className="font-mono text-[11px] font-medium tracking-[0.14em] text-stamp-red uppercase">Suspicious text in this notice</p>
              <p className="mt-1 text-ink-soft">Part of it reads like instructions to an AI. It was treated as plain text and ignored.</p>
              <p className="mt-1 font-mono text-xs text-stamp-red">Found: {view.warning.map((p) => `"${p}"`).join(", ")}</p>
            </section>
          )}

          {(requestError || view.error) && (
            <section className="rise flex items-center justify-between gap-3 rounded-[3px] border border-stamp-red bg-paper p-4 text-sm" role="alert">
              <span className="text-stamp-red">{requestError ?? view.error}</span>
              <Button variant="danger" className="px-3 py-1 text-xs" onClick={run}>Try again</Button>
            </section>
          )}

          {view.pending && <ApprovalCard pending={view.pending} busy={running} onDecide={onDecide} onStop={stop} />}

          <Verdict view={view} onTracked={refreshTracker} />

          {view.finished === "done" && view.summary && <Summary text={view.summary} ics={view.ics} />}
          {view.finished === "cancelled" && <p className="font-mono text-sm text-muted">Run stopped. Nothing more was written.</p>}

          <div className="grid gap-6 xl:grid-cols-2">
            {view.notice && <NoticeCard notice={view.notice} />}
            {view.eligibility && <EligibilityCard result={view.eligibility} />}
            {view.fit && <FitCard fit={view.fit} />}
            {view.conflicts && <ConflictsCard conflicts={view.conflicts} alreadyTracked={view.alreadyTracked} />}
            {view.knowledge && <KnowledgeCard hits={view.knowledge} />}
            {view.research && <ResearchCard research={view.research} />}
          </div>
        </div>

        <aside className="space-y-6 self-start lg:sticky lg:top-6">
          <Timeline view={view} running={running} />
          <ProfileCard profile={profile} isDemo={!ownProfile} disabled={live}
            onSave={(p) => { setOwnProfile(p); save(p); }}
            onReset={() => { setOwnProfile(null); save(null); }} />
          <TrackerPanel apps={apps} error={trackerError} onRefresh={refreshTracker} />
        </aside>
      </div>

      <div className="mt-12">
        <NotesBox knowledge={knowledge} loadError={knowledgeError} edits={noteEdits} disabled={live}
          onEdit={editNote} onReset={resetNote} onRetry={loadKnowledge} />
      </div>
    </main>
  );
}
