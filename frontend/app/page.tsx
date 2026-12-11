"use client";

import { Download, Play, ShieldAlert, Sparkles, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApprovalCard } from "@/components/Approval";
import { ConflictsCard, EligibilityCard, FitCard, KnowledgeCard, NoticeCard, ResearchCard } from "@/components/Results";
import { Timeline } from "@/components/Timeline";
import { TrackerPanel } from "@/components/Tracker";
import { decide, listTracker, startRun, stopRun } from "@/lib/api";
import { SAMPLES } from "@/lib/samples";
import type { AgentEvent, Application } from "@/lib/types";
import { deriveView } from "@/lib/view";

const MAX_CHARS = 12000;

export default function Home() {
  const [notice, setNotice] = useState(SAMPLES[0].text);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [apps, setApps] = useState<Application[]>([]);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const view = useMemo(() => deriveView(events), [events]);
  const onEvent = useCallback((e: AgentEvent) => setEvents((prev) => [...prev, e]), []);

  const refreshTracker = useCallback(() => {
    listTracker().then((a) => { setApps(a); setTrackerError(null); })
      .catch(() => setTrackerError("Could not reach the backend. If it was asleep, it takes about a minute to wake up."));
  }, []);
  useEffect(refreshTracker, [refreshTracker]);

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
    }
  }

  const run = () => {
    setEvents([]);
    stream((signal) => startRun(notice, onEvent, signal));
  };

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

  const started = events.length > 0;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-violet-300 uppercase">
            <Sparkles className="h-3.5 w-3.5" />Placement Copilot
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Paste a placement notice.{" "}
            <span className="bg-gradient-to-r from-violet to-pink bg-clip-text text-transparent">The agent does the rest.</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            It extracts the details, checks your eligibility with fixed rules, researches the company, scores the fit,
            checks for date clashes, and asks before it writes anything to your tracker.
          </p>
        </div>
        <p className="rounded-full border border-line px-3 py-1 text-xs text-zinc-400">Demo profile: IT · 2027 · CGPA 7.94</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-line bg-panel p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs text-zinc-500">Try a sample:</span>
              {SAMPLES.map((s) => (
                <button key={s.label} onClick={() => setNotice(s.text)} disabled={running}
                  className="rounded-full border border-line px-3 py-1 text-xs hover:border-violet/60 hover:text-violet-200 disabled:opacity-50">
                  {s.label}
                </button>
              ))}
            </div>
            <textarea value={notice} onChange={(e) => setNotice(e.target.value)} disabled={running} rows={9}
              placeholder="Paste the notice text here (from the mail, PDF or WhatsApp)"
              className="w-full resize-y rounded-xl border border-line bg-black/30 p-4 font-mono text-[13px] leading-relaxed text-zinc-200 outline-none focus:border-violet/60" />
            <div className="mt-3 flex items-center justify-between">
              <span className={`text-xs ${notice.length > MAX_CHARS ? "text-rose-300" : "text-zinc-500"}`}>
                {notice.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters
              </span>
              {running ? (
                <button onClick={stop} className="flex items-center gap-2 rounded-xl border border-rose-400/50 px-5 py-2.5 text-sm font-semibold text-rose-200 hover:bg-rose-500/10">
                  <Square className="h-4 w-4" />Stop
                </button>
              ) : (
                <button onClick={run} disabled={!notice.trim() || notice.length > MAX_CHARS}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet to-pink px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet/30 hover:brightness-110 disabled:opacity-40">
                  <Play className="h-4 w-4" />Run agent
                </button>
              )}
            </div>
          </section>

          {view.warning && (
            <div className="rise flex gap-3 rounded-2xl border border-rose-400/40 bg-rose-500/10 p-4 text-sm">
              <ShieldAlert className="h-5 w-5 shrink-0 text-rose-300" />
              <div>
                <p className="font-medium text-rose-200">This notice contains text that looks like instructions to an AI.</p>
                <p className="text-rose-200/70">Treated as data only. Found: {view.warning.map((p) => `"${p}"`).join(", ")}</p>
              </div>
            </div>
          )}

          {(requestError || view.error) && (
            <div className="rise flex items-center justify-between gap-3 rounded-2xl border border-rose-400/40 bg-rose-500/10 p-4 text-sm">
              <span className="text-rose-200">{requestError ?? view.error}</span>
              <button onClick={run} className="rounded-lg border border-rose-300/40 px-3 py-1 text-xs hover:bg-rose-500/10">Retry</button>
            </div>
          )}

          {view.pending && <ApprovalCard pending={view.pending} busy={running} onDecide={onDecide} />}

          {view.finished === "done" && view.summary && (
            <section className="rise rounded-2xl border border-violet/40 bg-violet/10 p-5">
              <p className="mb-2 text-xs font-semibold tracking-wide text-violet-300 uppercase">Agent summary</p>
              <p className="text-sm leading-relaxed whitespace-pre-line">{view.summary.replace(/\*\*/g, "")}</p>
              {view.ics && (
                <a download="deadline.ics" href={`data:text/calendar;charset=utf-8,${encodeURIComponent(view.ics)}`}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs hover:bg-white/5">
                  <Download className="h-4 w-4" />Add deadline to calendar (.ics)
                </a>
              )}
            </section>
          )}
          {view.finished === "cancelled" && <p className="text-sm text-zinc-400">Run stopped.</p>}

          <div className="grid gap-6 xl:grid-cols-2">
            {view.notice && <NoticeCard notice={view.notice} />}
            {view.eligibility && <EligibilityCard result={view.eligibility} />}
            {view.fit && <FitCard fit={view.fit} />}
            {view.conflicts && <ConflictsCard conflicts={view.conflicts} alreadyTracked={view.alreadyTracked} />}
            {view.knowledge && <KnowledgeCard hits={view.knowledge} />}
            {view.research && view.research.hits.length > 0 && <ResearchCard research={view.research} />}
          </div>
        </div>

        <aside className="space-y-6 self-start lg:sticky lg:top-6">
          {started ? <Timeline view={view} running={running} /> : (
            <div className="rounded-2xl border border-dashed border-line p-5 text-sm text-zinc-500">
              Press <b className="text-zinc-300">Run agent</b> to watch each step live.
            </div>
          )}
          <TrackerPanel apps={apps} error={trackerError} onRefresh={refreshTracker} />
        </aside>
      </div>
    </main>
  );
}
