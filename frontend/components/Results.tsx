import { AlertTriangle, BookOpen, Building2, CalendarClock, Check, ExternalLink, Gauge, Globe, ListChecks, Minus, X } from "lucide-react";
import type { Conflict, Eligibility, Fit, KnowledgeHit, Notice, Research } from "@/lib/types";
import { Card, Pill, formatDate } from "./ui";

export function NoticeCard({ notice }: { notice: Notice }) {
  const ctc = notice.ctc_lpa_min == null ? "Not stated"
    : notice.ctc_lpa_min === notice.ctc_lpa_max ? `${notice.ctc_lpa_min} LPA` : `${notice.ctc_lpa_min} to ${notice.ctc_lpa_max} LPA`;
  const facts: [string, string][] = [
    ["Role", notice.roles.join(", ") || "Not stated"],
    ["CTC", ctc],
    ["Stipend", notice.stipend_per_month ? `Rs ${notice.stipend_per_month.toLocaleString("en-IN")} / month` : "Not stated"],
    ["Bond", notice.bond_months ? `${notice.bond_months} months` : "None stated"],
    ["Location", [notice.locations.join(", "), notice.work_mode].filter(Boolean).join(" · ") || "Not stated"],
    ["Register by", formatDate(notice.registration_deadline)],
    ["Test dates", notice.test_dates.map((d) => formatDate(d)).join(", ") || "Not stated"],
  ];
  return (
    <Card title={notice.company} icon={<Building2 className="h-4 w-4 text-violet-300" />}>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {facts.map(([k, val]) => (
          <div key={k}>
            <dt className="text-xs text-zinc-500">{k}</dt>
            <dd className={`text-sm ${k === "Bond" && notice.bond_months ? "text-rose-300" : ""}`}>{val}</dd>
          </div>
        ))}
      </dl>
      {notice.bond_text && <p className="mt-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">&ldquo;{notice.bond_text}&rdquo;</p>}
    </Card>
  );
}

export function EligibilityCard({ result }: { result: Eligibility }) {
  return (
    <Card title="Eligibility" icon={<ListChecks className="h-4 w-4 text-violet-300" />}>
      <div className="mb-4 flex items-center gap-3">
        {result.eligible ? <Pill tone="green">Eligible</Pill> : <Pill tone="red">Not eligible</Pill>}
        <span className="text-xs text-zinc-500">Checked by fixed rules in code, not by the AI</span>
      </div>
      <table className="w-full text-sm">
        <tbody>
          {result.rules.map((r) => (
            <tr key={r.rule} className="border-t border-line">
              <td className="py-2 pr-3">
                {r.status === "pass" ? <Check className="h-4 w-4 text-emerald-400" />
                  : r.status === "fail" ? <X className="h-4 w-4 text-rose-400" /> : <Minus className="h-4 w-4 text-zinc-500" />}
              </td>
              <td className="py-2 pr-3 font-medium whitespace-nowrap">{r.rule}</td>
              <td className="py-2 text-zinc-400">{r.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.notes.map((n) => <p key={n} className="mt-3 text-xs text-zinc-500">{n}</p>)}
    </Card>
  );
}

export function FitCard({ fit }: { fit: Fit }) {
  const pct = (fit.score + 100) / 2; // -100..100 -> 0..100
  const tone = fit.score >= 40 ? "text-emerald-300" : fit.score >= 0 ? "text-amber-300" : "text-rose-300";
  return (
    <Card title="Fit score" icon={<Gauge className="h-4 w-4 text-violet-300" />}>
      <div className="flex items-end gap-2">
        <span className={`text-5xl font-semibold tabular-nums ${tone}`}>{fit.score > 0 ? `+${fit.score}` : fit.score}</span>
        <span className="mb-2 text-sm text-zinc-500">out of ±100</span>
      </div>
      <div className="relative mt-3 mb-5 h-2 rounded-full bg-gradient-to-r from-rose-500/60 via-amber-400/60 to-emerald-400/60">
        <div className="absolute -top-1 h-4 w-1.5 rounded bg-white shadow transition-all duration-700" style={{ left: `calc(${pct}% - 3px)` }} />
      </div>
      <p className="mb-4 text-sm text-zinc-300">{fit.summary}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <List title="Met" items={fit.must_haves_met} tone="text-emerald-300" />
        <List title="Missed" items={fit.must_haves_missed} tone="text-zinc-300" />
      </div>
      {fit.red_flags.length > 0 && (
        <div className="mt-4 rounded-xl bg-rose-500/10 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-rose-300"><AlertTriangle className="h-3.5 w-3.5" />Red flags</p>
          <ul className="space-y-1 text-sm text-rose-100">{fit.red_flags.map((f) => <li key={f}>• {f}</li>)}</ul>
        </div>
      )}
    </Card>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  return (
    <div>
      <p className="mb-1 text-xs text-zinc-500">{title}</p>
      {items.length === 0 ? <p className="text-sm text-zinc-600">None</p>
        : <ul className={`space-y-1 text-sm ${tone}`}>{items.map((i) => <li key={i}>• {i}</li>)}</ul>}
    </div>
  );
}

export function ResearchCard({ research }: { research: Research }) {
  return (
    <Card title="Web research" icon={<Globe className="h-4 w-4 text-violet-300" />}>
      <ul className="space-y-3">
        {research.hits.map((h) => (
          <li key={h.url}>
            <a href={h.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm font-medium text-violet-300 hover:underline">
              {h.title || h.url}<ExternalLink className="h-3 w-3" />
            </a>
            <p className="line-clamp-2 text-xs text-zinc-400">{h.snippet}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function KnowledgeCard({ hits }: { hits: KnowledgeHit[] }) {
  return (
    <Card title="From your notes" icon={<BookOpen className="h-4 w-4 text-violet-300" />}>
      {hits.length === 0 ? <p className="text-sm text-zinc-400">Nothing in your notes about this company yet.</p> : (
        <ul className="space-y-3">
          {hits.map((h, i) => (
            <li key={i}>
              <p className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                {h.heading}<span className="font-mono text-[11px] text-violet-300">{h.source}</span>
              </p>
              <p className="line-clamp-3 text-xs whitespace-pre-line text-zinc-400">{h.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ConflictsCard({ conflicts, alreadyTracked = [] }: { conflicts: Conflict[]; alreadyTracked?: string[] }) {
  return (
    <Card title="Date clashes" icon={<CalendarClock className="h-4 w-4 text-violet-300" />}>
      {alreadyTracked.length > 0 && (
        <p className="mb-2 text-sm text-amber-300">Already in your tracker: {alreadyTracked.join(", ")}</p>
      )}
      {conflicts.length === 0 ? <p className="text-sm text-emerald-300">No clashes with anything in your tracker.</p> : (
        <ul className="space-y-2 text-sm">
          {conflicts.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <Pill tone="amber">{c.kind}</Pill>
              <span>{formatDate(c.date)} clashes with <b>{c.clashes_with}</b> on {formatDate(c.clash_date)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
