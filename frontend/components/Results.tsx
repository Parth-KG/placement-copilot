import { ExternalLink } from "lucide-react";
import type { Conflict, Eligibility, Fit, KnowledgeHit, Notice, Research, SkillMatch } from "@/lib/types";
import { Card, formatDate } from "./ui";

export function NoticeCard({ notice }: { notice: Notice }) {
  const ctc = notice.ctc_lpa_min == null ? "Not stated"
    : notice.ctc_lpa_min === notice.ctc_lpa_max || notice.ctc_lpa_max == null ? `${notice.ctc_lpa_min} LPA` : `${notice.ctc_lpa_min} to ${notice.ctc_lpa_max} LPA`;
  const facts: [string, string][] = [
    ["Role", notice.roles.join(", ") || "Not stated"],
    ["CTC", ctc],
    ["Stipend", notice.stipend_per_month ? `Rs ${notice.stipend_per_month.toLocaleString("en-IN")} / month` : "Not stated"],
    ["Bond", notice.bond_months ? `${notice.bond_months} months` : "None stated"],
    ["Location", [notice.locations.join(", "), notice.work_mode].filter(Boolean).join(" · ") || "Not stated"],
    ["Register by", formatDate(notice.registration_deadline)],
    ["Test dates", notice.test_dates.map((d) => formatDate(d)).join(", ") || "Not stated"],
    ["Rounds", notice.rounds.join(", ") || "Not stated"],
    ["Skills asked", notice.required_skills?.join(", ") || "Not listed"],
  ];
  return (
    <Card title="What the notice says">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {facts.map(([k, val]) => (
          <div key={k}>
            <dt className="font-mono text-[11px] text-faint">{k}</dt>
            <dd className={`text-sm ${k === "Bond" && notice.bond_months ? "font-medium text-stamp-red" : ""}`}>{val}</dd>
          </div>
        ))}
      </dl>
      {notice.bond_text && (
        <blockquote className="mt-4 border-l-2 border-stamp-red pl-3 font-mono text-xs leading-relaxed text-stamp-red">
          &ldquo;{notice.bond_text}&rdquo;
        </blockquote>
      )}
    </Card>
  );
}

const RULE_MARK = {
  pass: { sign: "✓", word: "Pass", cls: "text-stamp-green" },
  fail: { sign: "✕", word: "Fail", cls: "text-stamp-red" },
  not_stated: { sign: "?", word: "Not stated", cls: "text-faint" },
};

export function EligibilityCard({ result }: { result: Eligibility }) {
  return (
    <Card title="Eligibility rules">
      <p className="mb-3 text-xs text-faint">Checked by fixed rules in code, not by the AI.</p>
      <table className="w-full text-sm">
        <tbody>
          {result.rules.map((r, i) => {
            const m = RULE_MARK[r.status] ?? RULE_MARK.not_stated;
            return (
              <tr key={`${i}-${r.rule}`} className="border-t border-dashed border-rule align-top">
                <td className={`w-6 py-2 font-mono font-medium ${m.cls}`}><span aria-hidden="true">{m.sign}</span><span className="sr-only">{m.word}</span></td>
                <td className="py-2 pr-3 font-medium whitespace-nowrap">{r.rule}</td>
                <td className="py-2 text-ink-soft">{r.reason}</td>
              </tr>
            );
          })}
          {result.skills && (
            <tr className="border-t border-dashed border-rule align-top">
              <td className="w-6 py-2 font-mono font-medium text-faint"><span aria-hidden="true">·</span><span className="sr-only">For information</span></td>
              <td className="py-2 pr-3 font-medium whitespace-nowrap">Skills</td>
              <td className="py-2 text-ink-soft">{skillsText(result.skills)}</td>
            </tr>
          )}
        </tbody>
      </table>
      {result.notes.map((n, i) => <p key={`${i}-${n}`} className="mt-3 text-xs text-faint">{n}</p>)}
    </Card>
  );
}

// Plain words for the skill match. Information only, so no pass or fail mark.
function skillsText({ required, matched, missing }: SkillMatch): string {
  if (required.length === 0) return "The notice lists no skills.";
  if (missing.length === 0) return required.length === 1 ? "You have the one it asks for." : `You have all ${required.length}.`;
  return `You have ${matched.length} of ${required.length} it asks for. Missing: ${missing.join(", ")}.`;
}

export function FitCard({ fit }: { fit: Fit }) {
  return (
    <Card title="Fit breakdown">
      <div className="grid gap-4 sm:grid-cols-2">
        <List title="Met" items={fit.must_haves_met} sign="✓" tone="text-stamp-green" />
        <List title="Missed" items={fit.must_haves_missed} sign="○" tone="text-faint" />
      </div>
      {fit.red_flags.length > 0 && (
        <div className="mt-4 border-t border-dashed border-rule pt-3">
          <p className="mb-1.5 font-mono text-[11px] text-stamp-red">Red flags</p>
          <List items={fit.red_flags} sign="✕" tone="text-stamp-red" />
        </div>
      )}
    </Card>
  );
}

function List({ title, items, sign, tone }: { title?: string; items: string[]; sign: string; tone: string }) {
  return (
    <div>
      {title && <p className="mb-1.5 font-mono text-[11px] text-faint">{title}</p>}
      {items.length === 0 ? <p className="text-sm text-faint">None</p> : (
        <ul className="space-y-1 text-sm">
          {items.map((t, i) => (
            <li key={`${i}-${t}`} className="flex gap-2"><span aria-hidden="true" className={tone}>{sign}</span><span className="text-ink-soft">{t}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ResearchCard({ research }: { research: Research }) {
  return (
    <Card title="Web research">
      {research.hits.length === 0 && <p className="text-sm text-ink-soft">No web results found for this company</p>}
      <ul className="space-y-3">
        {research.hits.map((h, i) => (
          <li key={`${i}-${h.url}`}>
            <a href={h.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium underline decoration-rule underline-offset-4 hover:decoration-ink">
              {h.title || h.url}<ExternalLink className="h-3 w-3 text-faint" />
            </a>
            <p className="line-clamp-2 text-xs text-muted">{h.snippet}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// Sample notes shipped for the demo start with "Demo note:". They are not the student's own notes, so hide them.
const isDemoNote = (h: KnowledgeHit) => h.text.trimStart().startsWith("Demo note:");

export function KnowledgeCard({ hits: allHits }: { hits: KnowledgeHit[] }) {
  const hits = allHits.filter((h) => !isDemoNote(h));
  return (
    <Card title="From your notes">
      {hits.length === 0 ? <p className="text-sm text-ink-soft">Nothing in your notes about this company yet.</p> : (
        <ul className="space-y-3">
          {hits.map((h, i) => (
            <li key={`${i}-${h.source}-${h.heading}`}>
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
                {h.heading}<span className="font-mono text-[11px] font-normal text-faint">{h.source}</span>
              </p>
              <p className="line-clamp-3 text-xs whitespace-pre-line text-muted">{h.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ConflictsCard({ conflicts, alreadyTracked = [] }: { conflicts: Conflict[]; alreadyTracked?: string[] }) {
  return (
    <Card title="Date clashes">
      {alreadyTracked.length > 0 && (
        <p className="mb-2 text-sm text-stamp-amber">Already in your tracker: {alreadyTracked.join(", ")}</p>
      )}
      {conflicts.length === 0 ? <p className="text-sm text-stamp-green">No clashes with anything in your tracker.</p> : (
        <ul className="space-y-2 text-sm">
          {conflicts.map((c, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-2">
              <span className="rounded-[3px] border border-stamp-amber px-1.5 font-mono text-[11px] text-stamp-amber uppercase">{c.kind}</span>
              <span>{formatDate(c.date)} clashes with <b className="font-medium">{c.clashes_with}</b> on {formatDate(c.clash_date)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
