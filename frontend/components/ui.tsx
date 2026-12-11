import type { ReactNode } from "react";

export function Card({ title, icon, children, className = "" }: {
  title: string; icon?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`rise relative rounded-2xl border border-line bg-panel p-5 backdrop-blur ${className}`}>
      <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold tracking-wide text-zinc-300 uppercase">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Pill({ tone, children }: { tone: "green" | "red" | "zinc" | "amber" | "violet"; children: ReactNode }) {
  const tones = {
    green: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    red: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
    amber: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
    violet: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
    zinc: "bg-zinc-500/15 text-zinc-300 ring-zinc-500/30",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${tones[tone]}`}>{children}</span>;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "Not stated";
  const d = new Date(iso);
  const hasTime = iso.includes("T");
  return d.toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
    ...(hasTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}
