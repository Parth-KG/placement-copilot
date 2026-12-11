// Turns the list of streamed events into what the screen shows.
// Keeping this a pure function makes the UI easy to reason about: same events, same screen.

import type { AgentEvent, Conflict, Eligibility, Fit, KnowledgeHit, Notice, Research } from "./types";

export type TimelineItem = {
  callId: string;
  tool: string;
  status: "running" | "ok" | "error" | "waiting";
  error?: string;
};

export type View = {
  runId: string | null;
  steps: number;
  maxSteps: number;
  timeline: TimelineItem[];
  notice: Notice | null;
  eligibility: Eligibility | null;
  fit: Fit | null;
  research: Research | null;
  conflicts: Conflict[] | null;
  alreadyTracked: string[];
  knowledge: KnowledgeHit[] | null;
  added: boolean;
  ics: string | null;
  pending: Extract<AgentEvent, { type: "approval_required" }> | null;
  warning: string[] | null;
  summary: string | null;
  error: string | null;
  finished: "done" | "cancelled" | "error" | null;
};

export function deriveView(events: AgentEvent[]): View {
  const v: View = {
    runId: null, steps: 0, maxSteps: 10, timeline: [], notice: null, eligibility: null, fit: null,
    research: null, conflicts: null, alreadyTracked: [], knowledge: null, added: false, ics: null, pending: null, warning: null,
    summary: null, error: null, finished: null,
  };
  const byCall = new Map<string, TimelineItem>();

  for (const e of events) {
    switch (e.type) {
      case "run_started": v.runId = e.run_id; break;
      case "warning": v.warning = e.phrases; break;
      case "step": v.steps = e.step; v.maxSteps = e.max_steps; break;
      case "tool_call": {
        const item: TimelineItem = { callId: e.call_id, tool: e.tool, status: "running" };
        byCall.set(e.call_id, item);
        v.timeline.push(item);
        break;
      }
      case "approval_required": {
        const item = byCall.get(lastCallFor(v.timeline, e.tool));
        if (item) item.status = "waiting";
        v.pending = e;
        break;
      }
      case "tool_result": {
        const item = byCall.get(e.call_id);
        if (item) {
          item.status = e.ok ? "ok" : "error";
          item.error = e.ok ? undefined : String(e.result.error ?? "failed");
        }
        if (v.pending?.tool === e.tool) v.pending = null;
        if (!e.ok) break;
        const r = e.result as never;
        if (e.tool === "extract_notice") v.notice = r;
        if (e.tool === "check_eligibility") v.eligibility = r;
        if (e.tool === "score_fit") v.fit = r;
        if (e.tool === "research_company") v.research = r;
        if (e.tool === "tracker_conflicts") {
          const c = e.result as { conflicts: Conflict[]; already_tracked?: string[] };
          v.conflicts = c.conflicts;
          v.alreadyTracked = c.already_tracked ?? [];
        }
        if (e.tool === "search_knowledge") v.knowledge = (e.result as { results: KnowledgeHit[] }).results;
        if (e.tool === "tracker_add") v.added = true;
        if (e.tool === "reminder_create") v.ics = (e.result as { ics: string }).ics;
        break;
      }
      case "done": v.finished = e.status; v.summary = e.summary ?? null; v.pending = null; break;
      case "error": v.finished = "error"; v.error = e.message; break;
    }
  }
  return v;
}

function lastCallFor(timeline: TimelineItem[], tool: string): string {
  for (let i = timeline.length - 1; i >= 0; i--) if (timeline[i].tool === tool) return timeline[i].callId;
  return "";
}

export const TOOL_LABELS: Record<string, string> = {
  extract_notice: "Read the notice",
  check_eligibility: "Check eligibility rules",
  search_knowledge: "Search my notes",
  research_company: "Research the company",
  tracker_conflicts: "Check date clashes",
  score_fit: "Score the fit",
  tracker_list: "Read the tracker",
  tracker_add: "Add to tracker",
  reminder_create: "Create deadline reminder",
};
