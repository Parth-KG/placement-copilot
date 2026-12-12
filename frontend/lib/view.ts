// Turns the list of streamed events into what the screen shows.
// Keeping this a pure function makes the UI easy to reason about: same events, same screen.

import type { AgentEvent, Conflict, Eligibility, Fit, KnowledgeHit, Notice, Research } from "./types";

export type StepStatus = "running" | "ok" | "error" | "waiting" | "skipped" | "stopped";

export type TimelineItem =
  | { kind: "tool"; callId: string; tool: string; status: StepStatus; error?: string }
  | { kind: "note"; id: string; message: string };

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
  reminderSet: boolean;
  skipped: string[];
  ics: string | null;
  pending: Extract<AgentEvent, { type: "approval_required" }> | null;
  // True once the run has paused for a sign-off. A retry after that starts the whole run again.
  hadApproval: boolean;
  warning: string[] | null;
  summary: string | null;
  error: string | null;
  finished: "done" | "cancelled" | "error" | null;
};

type ToolItem = Extract<TimelineItem, { kind: "tool" }>;

export function deriveView(events: AgentEvent[]): View {
  const v: View = {
    runId: null, steps: 0, maxSteps: 10, timeline: [], notice: null, eligibility: null, fit: null,
    research: null, conflicts: null, alreadyTracked: [], knowledge: null, added: false, reminderSet: false,
    skipped: [], ics: null, pending: null, hadApproval: false, warning: null, summary: null, error: null, finished: null,
  };
  const byCall = new Map<string, ToolItem>();

  for (const e of events) {
    switch (e.type) {
      case "run_started": v.runId = e.run_id; break;
      case "warning": v.warning = e.phrases; break;
      case "note": v.timeline.push({ kind: "note", id: `note-${v.timeline.length}`, message: e.message }); break;
      case "step": v.steps = e.step; v.maxSteps = e.max_steps; break;
      case "tool_call": {
        const item: ToolItem = { kind: "tool", callId: e.call_id, tool: e.tool, status: "running" };
        byCall.set(e.call_id, item);
        v.timeline.push(item);
        break;
      }
      case "approval_required": {
        const item = lastCallFor(v.timeline, e.tool);
        if (item) item.status = "waiting";
        v.pending = e;
        v.hadApproval = true;
        break;
      }
      case "tool_result": {
        const item = byCall.get(e.call_id);
        if (v.pending?.tool === e.tool) v.pending = null;
        if (e.rejected) {
          // The student said no. That is a decision, not a failure: grey, no error text.
          if (item) { item.status = "skipped"; item.error = undefined; }
          v.skipped.push(e.tool);
          break;
        }
        if (item) {
          item.status = e.ok ? "ok" : "error";
          item.error = e.ok ? undefined : String(e.result?.error ?? "failed");
        }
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
        if (e.tool === "reminder_create") { v.reminderSet = true; v.ics = (e.result as { ics?: string }).ics ?? null; }
        break;
      }
      case "done": v.finished = e.status; v.summary = e.summary ?? null; v.pending = null; endOpenSteps(v.timeline); break;
      case "error": v.finished = "error"; v.error = e.message; v.pending = null; endOpenSteps(v.timeline); break;
    }
  }
  return v;
}

// When a run ends (Stop, an error), steps still in flight will never get a result: stop their spinners.
function endOpenSteps(timeline: TimelineItem[]) {
  for (const item of timeline) if (item.kind === "tool" && (item.status === "running" || item.status === "waiting")) item.status = "stopped";
}

function lastCallFor(timeline: TimelineItem[], tool: string): ToolItem | undefined {
  for (let i = timeline.length - 1; i >= 0; i--) {
    const item = timeline[i];
    if (item.kind === "tool" && item.tool === tool) return item;
  }
  return undefined;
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
