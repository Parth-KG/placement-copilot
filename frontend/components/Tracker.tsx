import { RefreshCw, Table2 } from "lucide-react";
import type { Application } from "@/lib/types";
import { Card, formatDate } from "./ui";

export function TrackerPanel({ apps, error, onRefresh }: { apps: Application[]; error: string | null; onRefresh: () => void }) {
  return (
    <Card title="Your tracker (via MCP)" icon={<Table2 className="h-4 w-4 text-violet-300" />}>
      <button onClick={onRefresh} className="absolute top-5 right-5 text-zinc-500 hover:text-zinc-200" aria-label="Refresh">
        <RefreshCw className="h-4 w-4" />
      </button>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      {!error && apps.length === 0 && <p className="text-sm text-zinc-500">Nothing tracked yet.</p>}
      <ul className="divide-y divide-white/5">
        {apps.map((a) => (
          <li key={a.id} className="py-2.5">
            <p className="text-sm font-medium">{a.company} <span className="text-zinc-400">· {a.role}</span></p>
            <p className="text-xs text-zinc-500">
              Register by {formatDate(a.registration_deadline)}
              {a.test_dates.length > 0 && <> · Test {a.test_dates.map((d) => formatDate(d)).join(", ")}</>}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
