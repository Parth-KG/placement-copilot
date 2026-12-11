import { RefreshCw } from "lucide-react";
import type { Application } from "@/lib/types";
import { Card, formatDate } from "./ui";

export function TrackerPanel({ apps, error, onRefresh }: { apps: Application[]; error: string | null; onRefresh: () => void }) {
  return (
    <Card title="Your tracker"
      action={<button onClick={onRefresh} className="text-faint hover:text-ink" aria-label="Refresh the tracker"><RefreshCw className="h-3.5 w-3.5" /></button>}>
      {error && <p className="text-sm text-stamp-red">{error}</p>}
      {!error && apps.length === 0 && <p className="text-sm text-faint">Nothing tracked yet. Approved roles appear here.</p>}
      <ul>
        {apps.map((a) => (
          <li key={a.id} className="border-b border-dashed border-rule py-2.5 first:pt-0 last:border-b-0 last:pb-0">
            <p className="text-sm"><span className="font-medium">{a.company}</span> <span className="text-muted">· {a.role}</span></p>
            <p className="font-mono text-[11px] text-faint">
              Register by {formatDate(a.registration_deadline)}
              {a.test_dates.length > 0 && <> · Test {a.test_dates.map((d) => formatDate(d)).join(", ")}</>}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
