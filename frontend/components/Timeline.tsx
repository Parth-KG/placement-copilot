import { Check, CircleAlert, Hand, Loader2 } from "lucide-react";
import { TOOL_LABELS, type View } from "@/lib/view";
import { Card } from "./ui";

export function Timeline({ view, running }: { view: View; running: boolean }) {
  return (
    <Card title="Agent steps">
      <div className="mb-4 flex items-center justify-between text-xs text-zinc-400">
        <span>Step {view.steps} of {view.maxSteps} max</span>
        {running && <span className="flex items-center gap-1.5 text-violet-300"><span className="pulse-ring h-2 w-2 rounded-full bg-violet-400" />Thinking</span>}
      </div>
      <div className="mb-4 h-1 overflow-hidden rounded-full bg-white/5">
        <div className="h-full bg-gradient-to-r from-violet to-pink transition-all duration-500"
             style={{ width: `${(view.steps / view.maxSteps) * 100}%` }} />
      </div>
      {view.timeline.length === 0 && <p className="text-sm text-zinc-500">The agent&apos;s tool calls appear here as it works.</p>}
      <ol className="space-y-2">
        {view.timeline.map((item) => (
          <li key={item.callId} className="rise flex items-start gap-3 rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
            <StatusIcon status={item.status} />
            <div className="min-w-0">
              <p className="text-sm font-medium">{TOOL_LABELS[item.tool] ?? item.tool}</p>
              <p className="font-mono text-[11px] text-zinc-500">{item.tool}()</p>
              {item.error && <p className="mt-1 text-xs text-rose-300">{item.error}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function StatusIcon({ status }: { status: string }) {
  if (status === "running") return <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-violet-300" />;
  if (status === "ok") return <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />;
  if (status === "waiting") return <Hand className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />;
  return <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />;
}
