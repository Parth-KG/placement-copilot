"use client";

import type { CSSProperties } from "react";
import { TOOL_LABELS, type StepStatus, type TimelineItem, type View } from "@/lib/view";
import AnimatedList from "./reactbits/AnimatedList";
import LatticeLoader from "./reactbits/LatticeLoader";
import StatusMark, { type StatusMarkStatus } from "./reactbits/StatusMark";
import { Card } from "./ui";

const MARK: Record<StepStatus, { status: StatusMarkStatus; color: string }> = {
  running: { status: "running", color: "#1d1b17" },
  ok: { status: "done", color: "#1d1b17" },
  error: { status: "failed", color: "#1d1b17" },
  waiting: { status: "pending", color: "#9a6400" },
  skipped: { status: "cancelled", color: "#6e6656" },
  stopped: { status: "cancelled", color: "#6e6656" },
};

// AnimatedList ships with raised tiles; on paper each step is a ruled line instead.
const PAPER_LIST = {
  "--al-tile": "transparent", "--al-tile-shadow": "none", "--al-tile-edge": "transparent",
  "--al-tile-highlight": "transparent", "--al-ink": "#1d1b17", "--al-muted": "#6e6656",
  "--al-hover": "none", "--al-press": "none", "--al-active": "none",
} as CSSProperties;

export function Timeline({ view, running }: { view: View; running: boolean }) {
  const items = view.timeline.map((item) => ({ id: item.kind === "tool" ? item.callId : item.id, title: "", item }));
  return (
    <Card title="Agent log" action={<span className="font-mono text-[11px] text-faint">
      {view.finished === "done" ? `Finished in ${view.steps} step${view.steps === 1 ? "" : "s"}` : `Step ${view.steps} of ${view.maxSteps}`}
    </span>}>
      <div className="mb-3 h-[2px] bg-rule-soft">
        <div className="h-full bg-ink transition-all duration-500" style={{ width: `${(view.steps / view.maxSteps) * 100}%` }} />
      </div>
      <div className="mb-2 min-h-6 text-ink-soft">
        <Status view={view} running={running} />
      </div>
      {items.length === 0 ? (
        <p className="py-2 text-sm text-faint">Each tool the agent uses is written here as it happens.</p>
      ) : (
        <div aria-live="polite" aria-relevant="additions">
          <AnimatedList items={items} animation="slide" stagger={0.04} frame={false} showGradients={false}
            displayScrollbar={false} enableArrowNavigation={false} selectOnHover={false} theme="light"
            width="100%" maxHeight="none" radius={0} gap={0} style={PAPER_LIST}
            itemClassName="px-0! py-2.5! border-b border-dashed border-rule"
            renderItem={(entry) => <Row item={(entry as (typeof items)[number]).item} />} />
        </div>
      )}
    </Card>
  );
}

function Status({ view, running }: { view: View; running: boolean }) {
  if (!running && view.pending) {
    return <p className="font-mono text-[12px] text-stamp-amber">Paused until you sign off below the notice</p>;
  }
  const status = running ? "working" : view.finished === "done" ? "done" : view.finished ? "error" : "working";
  if (!running && !view.finished) return null;
  return (
    <LatticeLoader status={status} label="Thinking" doneLabel="Finished"
      errorLabel={view.finished === "cancelled" ? "Stopped" : "Stopped on an error"} showTimer={false}
      color="#1d1b17" doneColor="#2f6b2a" errorColor={view.finished === "cancelled" ? "#6e6656" : "#b8322a"}
      cellSize={5} gap={2} fontSize={13} />
  );
}

function Row({ item }: { item: TimelineItem }) {
  if (item.kind === "note") {
    return <p className="w-full pl-8 font-mono text-[11px] leading-snug text-faint">Note: {item.message}</p>;
  }
  const mark = MARK[item.status];
  return (
    <div className="flex w-full min-w-0 items-start gap-3">
      <StatusMark status={mark.status} color={mark.color} doneColor="#2f6b2a" errorColor="#b8322a" size={18} strike={false} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${item.status === "skipped" || item.status === "stopped" ? "text-faint" : ""}`}>{TOOL_LABELS[item.tool] ?? item.tool}</p>
        <p className="font-mono text-[11px] text-faint">{item.tool}()</p>
        {item.error && <p className="mt-1 text-xs text-stamp-red">{item.error}</p>}
      </div>
      {item.status === "waiting" && <span className="shrink-0 font-mono text-[11px] text-stamp-amber">Waiting for you</span>}
      {item.status === "skipped" && <span className="shrink-0 font-mono text-[11px] text-faint">Skipped by you</span>}
      {item.status === "stopped" && <span className="shrink-0 font-mono text-[11px] text-faint">Stopped</span>}
    </div>
  );
}
