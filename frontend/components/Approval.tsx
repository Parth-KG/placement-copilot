import type { View } from "@/lib/view";
import { Button, formatDate } from "./ui";

// The sign-off slip. Deliberately still: no moving border, just a dashed edge and plain words.
export function ApprovalCard({ pending, busy, onDecide, onStop }: {
  pending: NonNullable<View["pending"]>; busy: boolean; onDecide: (approved: boolean) => void; onStop: () => void;
}) {
  const isReminder = pending.tool === "reminder_create";
  const company = pending.company ?? "this company";
  const due = pending.args.due_at ?? pending.args.registration_deadline;
  const deadline = typeof due === "string" ? formatDate(due) : null;
  return (
    <section className="rise rounded-[3px] border-2 border-dashed border-ink bg-paper p-5" aria-live="assertive">
      <p className="font-mono text-[11px] font-medium tracking-[0.14em] text-stamp-amber uppercase">Needs your sign-off</p>
      <p className="mt-2 font-serif text-xl leading-snug font-semibold">
        {isReminder
          ? <>Create a reminder for the {company} registration deadline{deadline ? <>, {deadline}</> : null}?</>
          : <>Add {roleOnly(String(pending.args.role ?? "this role"), pending.company)} at {company} to your tracker?</>}
      </p>
      <p className="mt-2 text-sm text-muted">
        The agent has paused. Nothing is written until you choose, and the server runs only this exact action, once.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="solid" disabled={busy} onClick={() => onDecide(true)}>Approve</Button>
        <Button variant="outline" disabled={busy} onClick={() => onDecide(false)}>Reject</Button>
        <Button variant="quiet" disabled={busy} onClick={onStop} className="ml-auto px-0">Stop the run</Button>
      </div>
    </section>
  );
}

// The model sometimes writes "Role at Company" as the role. Drop the company part so it is not shown twice.
function roleOnly(role: string, company: string | null): string {
  if (!company) return role;
  return role.replace(new RegExp(`\\s+(at|@|-)\\s+${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "");
}
