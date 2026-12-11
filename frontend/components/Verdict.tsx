"use client";

import type { View } from "@/lib/view";
import CountUp from "./reactbits/CountUp";
import { Stamp, fitColor, formatDate, type Ink } from "./ui";

// The decision at a glance: who, the stamps, the fit score and the three facts that matter most.
export function Verdict({ view }: { view: View }) {
  const n = view.notice;
  if (!n) return null;
  const stamps: { ink: Ink; text: string }[] = [];
  const e = view.eligibility;
  if (e) {
    stamps.push(e.eligible ? { ink: "green", text: "Eligible" } : { ink: "red", text: "Not eligible" });
    const unknown = e.rules.filter((r) => r.status === "not_stated").length;
    if (e.eligible && unknown > 0) stamps.push({ ink: "amber", text: `${unknown} rule${unknown > 1 ? "s" : ""} not stated` });
  }
  if (n.bond_months) stamps.push({ ink: "red", text: `Bond ${n.bond_months} months` });
  if (view.conflicts && view.conflicts.length > 0) stamps.push({ ink: "amber", text: "Date clash" });
  if (view.alreadyTracked.length > 0) stamps.push({ ink: "amber", text: "Already tracked" });
  if (view.added) stamps.push({ ink: "green", text: "Added to tracker" });
  if (view.skipped.includes("tracker_add")) stamps.push({ ink: "ink", text: "Not added" });
  if (view.reminderSet) stamps.push({ ink: "green", text: "Reminder set" });
  const tilts = [-3, 2, -1.5, 2.5, -2, 1.5, -2.5];

  const ctc = n.ctc_lpa_min == null ? "Not stated"
    : n.ctc_lpa_min === n.ctc_lpa_max || n.ctc_lpa_max == null ? `${n.ctc_lpa_min} LPA` : `${n.ctc_lpa_min} to ${n.ctc_lpa_max} LPA`;
  const facts: [string, string][] = [
    ["CTC", ctc],
    ["Register by", formatDate(n.registration_deadline)],
    ["First test", n.test_dates.length ? formatDate(n.test_dates[0]) : "Not stated"],
  ];
  const fit = view.fit;

  return (
    <section className="rise rounded-[3px] border border-rule bg-paper p-6 shadow-[0_1px_2px_rgb(29_27_23/0.06),0_8px_24px_-12px_rgb(29_27_23/0.18)]">
      <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Verdict</p>
      <h2 className="mt-1 font-serif text-3xl font-semibold tracking-tight">{n.company}</h2>
      <p className="mt-0.5 text-sm text-ink-soft">{n.roles.join(", ") || "Role not stated"}</p>

      {stamps.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-3">
          {stamps.map((s, i) => <Stamp key={s.text} ink={s.ink} tilt={tilts[i % tilts.length]} delay={i * 90}>{s.text}</Stamp>)}
        </div>
      )}

      <div className="mt-6 grid gap-6 border-t border-rule pt-5 sm:grid-cols-[auto_1fr]">
        <div className="min-w-40">
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Fit score</p>
          {fit ? (
            <>
              <p className="font-serif text-6xl leading-none font-bold tabular-nums" style={{ color: fitColor(fit.score) }}>
                <CountUp key={fit.score} from={0} to={fit.score} duration={1.2} trigger="load" prefix={fit.score > 0 ? "+" : ""} />
              </p>
              <p className="mt-1 text-xs text-faint">out of ±100</p>
              <div className="relative mt-3 h-1.5 w-40 rounded-full" aria-hidden="true"
                style={{ background: "linear-gradient(to right in oklch, var(--color-stamp-red), var(--color-stamp-amber), var(--color-stamp-green))" }}>
                <div className="absolute -top-1 h-3.5 w-1 rounded-sm bg-ink transition-all duration-700" style={{ left: `calc(${(fit.score + 100) / 2}% - 2px)` }} />
              </div>
            </>
          ) : <p className="mt-2 font-mono text-sm text-faint">Not scored yet</p>}
        </div>
        <div className="min-w-0">
          {fit && <p className="text-[15px] leading-relaxed text-ink-soft">{fit.summary}</p>}
          {fit && fit.red_flags.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm text-stamp-red">
              {fit.red_flags.slice(0, 3).map((f, i) => <li key={`${i}-${f}`} className="flex gap-2"><span aria-hidden="true">✕</span><span>{f}</span></li>)}
            </ul>
          )}
          <dl className="mt-4 grid grid-cols-3 gap-4">
            {facts.map(([k, val]) => (
              <div key={k}>
                <dt className="font-mono text-[11px] text-faint">{k}</dt>
                <dd className="text-sm font-medium">{val}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
