import { CalendarPlus, ShieldCheck } from "lucide-react";
import type { View } from "@/lib/view";

export function ApprovalCard({ pending, busy, onDecide }: {
  pending: NonNullable<View["pending"]>; busy: boolean; onDecide: (approved: boolean) => void;
}) {
  const isReminder = pending.tool === "reminder_create";
  return (
    <section className="rise rounded-2xl border border-amber-400/40 bg-amber-400/[0.07] p-5 shadow-[0_0_40px_-10px] shadow-amber-400/30">
      <p className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-300 uppercase">
        <ShieldCheck className="h-4 w-4" />Your approval is needed
      </p>
      <p className="mb-4 text-lg font-medium">
        {isReminder
          ? <>Create a reminder for the <b>{pending.company}</b> registration deadline?</>
          : <>Add <b>{roleOnly(String(pending.args.role), pending.company)}</b> at <b>{pending.company}</b> to your tracker?</>}
      </p>
      <p className="mb-4 text-xs text-zinc-400">
        The agent has paused. Nothing is written until you choose; the server only runs this exact action, once.
      </p>
      <div className="flex gap-3">
        <button disabled={busy} onClick={() => onDecide(true)}
          className="flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-amber-300 disabled:opacity-50">
          {isReminder && <CalendarPlus className="h-4 w-4" />}Approve
        </button>
        <button disabled={busy} onClick={() => onDecide(false)}
          className="rounded-xl border border-line px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50">
          Reject
        </button>
      </div>
    </section>
  );
}

// The model sometimes writes "Role at Company" as the role. Drop the company part so it is not shown twice.
function roleOnly(role: string, company: string | null): string {
  if (!company) return role;
  return role.replace(new RegExp(`\\s+(at|@|-)\\s+${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "");
}
