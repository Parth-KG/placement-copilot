import { Download } from "lucide-react";
import type { ReactNode } from "react";

// The agent's closing note. The model writes light markdown (bold, bullets, numbered lines),
// so render just those as React elements. No HTML is ever injected.
export function Summary({ text, ics }: { text: string; ics: string | null }) {
  return (
    <section className="rise rounded-[3px] border border-rule bg-paper p-6">
      <p className="mb-3 font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Agent&apos;s note</p>
      <div className="space-y-2 text-[15px] leading-relaxed text-ink-soft">{renderLite(text)}</div>
      {ics && (
        <a download="deadline.ics" href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
          className="mt-5 inline-flex items-center gap-2 rounded-[3px] border border-ink px-3 py-2 text-sm font-medium hover:bg-ink/5">
          <Download className="h-4 w-4" />Add the deadline to your calendar (.ics)
        </a>
      )}
    </section>
  );
}

function inline(s: string, key: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={`${key}-${i}`} className="font-semibold text-ink">{part.slice(2, -2)}</strong>
      : <span key={`${key}-${i}`}>{part}</span>);
}

function renderLite(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const k = `l${out.length}`;
    const items = list.items.map((it, i) => <li key={`${k}-${i}`}>{inline(it, `${k}-${i}`)}</li>);
    out.push(list.ordered
      ? <ol key={k} className="list-decimal space-y-1 pl-5">{items}</ol>
      : <ul key={k} className="list-disc space-y-1 pl-5 marker:text-faint">{items}</ul>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const k = `p${out.length}`;
    out.push(heading
      ? <p key={k} className="pt-1 font-semibold text-ink">{inline(heading[1], k)}</p>
      : <p key={k}>{inline(line, k)}</p>);
  }
  flush();
  return out;
}
