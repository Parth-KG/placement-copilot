import { describe, expect, it } from "vitest";
import type { AgentEvent } from "./types";
import { deriveView, type TimelineItem } from "./view";

// Same events, same screen: these pin down how the stream turns into what the page shows.

const call = (tool: string, id: string): AgentEvent => ({ type: "tool_call", tool, args: "{}", call_id: id });
const ok = (tool: string, id: string, result: Record<string, unknown> = {}): AgentEvent =>
  ({ type: "tool_result", tool, ok: true, call_id: id, result });
const status = (items: TimelineItem[], id: string) =>
  items.find((i) => i.kind === "tool" && i.callId === id && true) as Extract<TimelineItem, { kind: "tool" }>;

const approval: AgentEvent = { type: "approval_required", action_id: "a1", tool: "tracker_add", args: { role: "SDE" }, company: "Acme" };

describe("deriveView", () => {
  it("marks a step done and keeps its result", () => {
    const v = deriveView([call("score_fit", "c1"), ok("score_fit", "c1", { score: 40, must_haves_met: [], must_haves_missed: [], red_flags: [], summary: "ok" })]);
    expect(status(v.timeline, "c1").status).toBe("ok");
    expect(v.fit?.score).toBe(40);
  });

  it("pauses for a sign-off: step waits, pending is set, and a retry would start over", () => {
    const v = deriveView([call("tracker_add", "c1"), approval]);
    expect(status(v.timeline, "c1").status).toBe("waiting");
    expect(v.pending?.action_id).toBe("a1");
    expect(v.hadApproval).toBe(true);
  });

  it("shows a rejected action as skipped by the student, not as an error", () => {
    const v = deriveView([
      call("tracker_add", "c1"), approval,
      { type: "tool_result", tool: "tracker_add", ok: false, rejected: true, call_id: "c1", result: { error: "rejected" } },
    ]);
    const step = status(v.timeline, "c1");
    expect(step.status).toBe("skipped");
    expect(step.error).toBeUndefined();
    expect(v.pending).toBeNull();
    expect(v.skipped).toEqual(["tracker_add"]);
  });

  it("shows a real tool failure as an error with its message", () => {
    const v = deriveView([call("research_company", "c1"),
      { type: "tool_result", tool: "research_company", ok: false, call_id: "c1", result: { error: "timeout" } }]);
    expect(status(v.timeline, "c1").status).toBe("error");
    expect(status(v.timeline, "c1").error).toBe("timeout");
  });

  it("stops the spinners of steps still running when the run is stopped", () => {
    const v = deriveView([call("extract_notice", "c1"), { type: "done", status: "cancelled" }]);
    expect(status(v.timeline, "c1").status).toBe("stopped");
    expect(v.finished).toBe("cancelled");
  });

  it("keeps clashes, already tracked companies, notes and the reminder file", () => {
    const v = deriveView([
      call("tracker_conflicts", "c1"),
      ok("tracker_conflicts", "c1", { conflicts: [{ date: "2026-12-15", clashes_with: "B", clash_date: "2026-12-14", kind: "test" }], already_tracked: ["Acme"] }),
      call("search_knowledge", "c2"), ok("search_knowledge", "c2", { results: [{ source: "a.md", heading: "A", text: "t", score: 1 }] }),
      { type: "note", message: "Reminded the agent" },
      call("reminder_create", "c3"), ok("reminder_create", "c3", { ics: "BEGIN:VCALENDAR" }),
    ]);
    expect(v.conflicts).toHaveLength(1);
    expect(v.alreadyTracked).toEqual(["Acme"]);
    expect(v.knowledge?.[0].source).toBe("a.md");
    expect(v.timeline.some((i) => i.kind === "note")).toBe(true);
    expect(v.reminderSet).toBe(true);
    expect(v.ics).toBe("BEGIN:VCALENDAR");
  });

  it("records an error event and ends the run", () => {
    const v = deriveView([call("score_fit", "c1"), { type: "error", message: "boom" }]);
    expect(v.finished).toBe("error");
    expect(v.error).toBe("boom");
    expect(status(v.timeline, "c1").status).toBe("stopped");
  });
});
