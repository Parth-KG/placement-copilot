"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { decide as decideAction, startRun, stopRun } from "./api";
import type { AgentEvent, Profile } from "./types";
import { deriveView } from "./view";

// One agent run as the page sees it: the events so far, the view built from them, and the actions
// (start, approve or reject, stop). `onSettled` runs after every request, to refresh the tracker and notes.
export function useAgentRun(onSettled: () => void) {
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;
  // A new run replaces the old results only when its first event arrives, so a request the
  // server refuses (bad profile, note too long) keeps the last results on screen.
  const freshRef = useRef(false);

  const view = useMemo(() => deriveView(events), [events]);
  const onEvent = useCallback((e: AgentEvent) => {
    if (freshRef.current) { freshRef.current = false; setEvents([e]); return; }
    setEvents((prev) => [...prev, e]);
  }, []);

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
      settledRef.current();
    }
  }

  // Without a profile of their own, the server uses its demo profile.
  const start = (notice: string, profile: Profile | null, noteEdits: Record<string, string>) => {
    freshRef.current = true;
    stream((signal) => startRun(notice, profile, noteEdits, onEvent, signal));
  };

  const decide = (approved: boolean) => {
    if (!view.pending) return;
    const id = view.pending.action_id;
    stream((signal) => decideAction(id, approved, onEvent, signal));
  };

  // Works while streaming and while the run is paused for a sign-off.
  const stop = () => {
    abortRef.current?.abort();
    if (view.runId) stopRun(view.runId);
    onEvent({ type: "done", status: "cancelled" });
  };

  // A problem found in the browser before any request is sent (for example a note that is too long).
  const fail = (message: string) => setRequestError(message);

  return { events, view, running, requestError, live: running || !!view.pending, start, decide, stop, fail };
}
