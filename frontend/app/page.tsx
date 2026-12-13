"use client";

import { useCallback, useEffect, useState } from "react";
import { ApprovalCard } from "@/components/Approval";
import { NotesBox } from "@/components/Notes";
import { ProfileCard } from "@/components/Profile";
import { ConflictsCard, EligibilityCard, FitCard, KnowledgeCard, NoticeCard, ResearchCard } from "@/components/Results";
import { Summary } from "@/components/Summary";
import { Timeline } from "@/components/Timeline";
import { TrackerPanel } from "@/components/Tracker";
import { Button, Logo } from "@/components/ui";
import { Verdict, VerdictPlaceholder } from "@/components/Verdict";
import { MAX_NOTE_CHARS, MAX_NOTICE_CHARS, getDemoProfile, listTracker } from "@/lib/api";
import { SAMPLES } from "@/lib/samples";
import type { Application, Profile } from "@/lib/types";
import { useAgentRun } from "@/lib/useAgentRun";
import { useNoteEdits } from "@/lib/useNoteEdits";

const PROFILE_KEY = "placement-copilot-profile";

// Browser storage can be missing or throw (private mode, blocked storage). The app works without it.
function loadSaved(): Profile | null {
  try { const raw = localStorage.getItem(PROFILE_KEY); return raw ? (JSON.parse(raw) as Profile) : null; } catch { return null; }
}
function save(p: Profile | null) {
  try { if (p) localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); else localStorage.removeItem(PROFILE_KEY); } catch { /* not saved */ }
}

export default function Home() {
  const [notice, setNotice] = useState(SAMPLES[0].text);
  const [apps, setApps] = useState<Application[]>([]);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [demoProfile, setDemoProfile] = useState<Profile | null>(null);
  const [ownProfile, setOwnProfile] = useState<Profile | null>(null);
  const [today, setToday] = useState("");
  const [editProfileSignal, setEditProfileSignal] = useState(0);
  const profile = ownProfile ?? demoProfile;

  const refreshTracker = useCallback(() => {
    listTracker().then((a) => { setApps(a); setTrackerError(null); })
      .catch(() => setTrackerError("Could not reach the server. If it was asleep, it takes about a minute to wake up."));
    getDemoProfile().then(setDemoProfile).catch(() => undefined);
  }, []);

  const notes = useNoteEdits();
  // After every request: the agent may have added to the tracker or saved a note.
  const agent = useAgentRun(() => { refreshTracker(); notes.reload(); });
  const { view, events, running, requestError, live } = agent;

  useEffect(() => {
    refreshTracker();
    setOwnProfile(loadSaved());
    setToday(new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
  }, [refreshTracker]);

  const run = () => {
    const tooLongNotes = Object.entries(notes.changed).filter(([, t]) => t.length > MAX_NOTE_CHARS).map(([p]) => p);
    if (tooLongNotes.length) {
      agent.fail(`Note too long (limit ${MAX_NOTE_CHARS.toLocaleString("en-IN")} characters): ${tooLongNotes.join(", ")}. Shorten it or reset it in Your notes.`);
      return;
    }
    agent.start(notice, ownProfile, notes.changed);
  };
  const stop = agent.stop;
  const onDecide = agent.decide;

  const tooLong = notice.length > MAX_NOTICE_CHARS;

  return (
    <main className="mx-auto max-w-[1200px] px-5 pt-8 pb-16 sm:px-8">
      <header className="mb-8">
        <div className="flex items-baseline justify-between gap-4 border-b-2 border-ink pb-2">
          <p className="flex items-center gap-2.5 font-serif text-2xl font-bold tracking-tight"><Logo size={30} />Placement Copilot</p>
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
            <p className="mt-3 text-xs text-muted">
              {profile ? (
                <>
                  <span className="font-mono text-faint">Checking against: </span>
                  {profile.name} · {profile.branch} · {profile.batch} · CGPA {profile.ug_cgpa}{" "}
                  <button onClick={() => setEditProfileSignal((n) => n + 1)} disabled={live}
                    className="ml-1 font-mono text-[11px] text-ink underline underline-offset-4 disabled:opacity-40">Change</button>
                </>
              ) : <span className="font-mono text-faint">Loading your profile</span>}
            </p>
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
              <span>
                <span className="text-stamp-red">{requestError ?? view.error}</span>
                {/* The server cannot pick up a run after an error, so say plainly that it starts again. */}
                {view.hadApproval && <span className="mt-1 block text-xs text-muted">Starting over runs every step again, including the ones you already signed off.</span>}
              </span>
              <Button variant="danger" className="shrink-0 px-3 py-1 text-xs" onClick={run}>{view.hadApproval ? "Start over" : "Try again"}</Button>
            </section>
          )}

          {view.pending && <ApprovalCard pending={view.pending} busy={running} onDecide={onDecide} onStop={stop} />}

          {events.length === 0 && !requestError && <VerdictPlaceholder />}
          <Verdict view={view} onTracked={refreshTracker} />

          {view.finished === "done" && view.summary && <Summary text={view.summary} ics={view.ics} />}
          {view.finished === "cancelled" && <p className="font-mono text-sm text-muted">Run stopped. Nothing more was written.</p>}

          <div className="space-y-6">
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
          <ProfileCard profile={profile} isDemo={!ownProfile} disabled={live} editSignal={editProfileSignal}
            onSave={(p) => { setOwnProfile(p); save(p); }}
            onReset={() => { setOwnProfile(null); save(null); }} />
          <TrackerPanel apps={apps} error={trackerError} onRefresh={refreshTracker} />
        </aside>
      </div>

      <div className="mt-12">
        <NotesBox knowledge={notes.knowledge} loadError={notes.error} edits={notes.edits} disabled={live}
          onEdit={notes.edit} onReset={notes.reset} onRetry={notes.reload}
          onSaveAgentNote={notes.saveAgentNote} onDeleteAgentNote={notes.deleteAgentNote} />
      </div>
    </main>
  );
}
