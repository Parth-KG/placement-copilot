import type { ReactNode } from "react";

// A sheet of paper on the board. The border darkens a little under the cursor.
export function Card({ title, icon, children, className = "", action }: {
  title: string; icon?: ReactNode; children: ReactNode; className?: string; action?: ReactNode;
}) {
  return (
    <div className={`rise ${className}`}>
      <div className="rounded-[3px] border border-rule bg-paper shadow-[0_1px_2px_rgb(29_27_23/0.05),0_6px_18px_-10px_rgb(29_27_23/0.18)] transition-colors duration-200 hover:border-ink/45">
        <section className="relative p-5">
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-rule pb-2">
            <h2 className="flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
              {icon}{title}
            </h2>
            {action}
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}

// Plain paper, no hover effect. For the notice input and the sign-off slip.
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[3px] border border-rule bg-paper ${className}`}>{children}</section>;
}

export type Ink = "red" | "green" | "amber" | "ink";
const INK: Record<Ink, string> = {
  red: "text-stamp-red border-stamp-red",
  green: "text-stamp-green border-stamp-green",
  amber: "text-stamp-amber border-stamp-amber",
  ink: "text-ink border-ink",
};

// A rubber stamp. Each one sits at its own small angle, like a real one pressed by hand.
export function Stamp({ ink, tilt = 0, delay = 0, children }: { ink: Ink; tilt?: number; delay?: number; children: ReactNode }) {
  return (
    <span className={`stamp-in inline-block rounded-[3px] border-2 px-2.5 py-1 font-mono text-[12px] font-medium tracking-[0.12em] uppercase ${INK[ink]}`}
      style={{ ["--tilt" as string]: `${tilt}deg`, animationDelay: `${delay}ms` }}>
      {children}
    </span>
  );
}

// Fit score colour: deep red at -100, amber at 0, deep green at +100, blended in OKLCH
// so the middle shades stay clean instead of turning a muddy brown.
export function fitColor(score: number): string {
  const s = Math.max(-100, Math.min(100, score));
  if (s < 0) return `color-mix(in oklch, var(--color-stamp-red) ${-s}%, var(--color-stamp-amber))`;
  return `color-mix(in oklch, var(--color-stamp-green) ${s}%, var(--color-stamp-amber))`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "Not stated";
  // Show the date and time as the notice wrote them. Ignore any timezone the
  // model attached, so "13 Dec" never turns into "14 Dec, 5:29 am" in IST.
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return iso;
  const [, y, mo, d, h, mi] = m;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const date = `${Number(d)} ${months[Number(mo) - 1]} ${y}`;
  if (!h || (h === "00" && mi === "00") || (h === "23" && mi === "59")) return date;
  const hour = Number(h) % 12 || 12;
  return `${date}, ${hour}:${mi} ${Number(h) < 12 ? "am" : "pm"}`;
}

export function Button({ children, onClick, disabled, variant = "outline", type = "button", className = "" }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "solid" | "outline" | "danger" | "quiet";
  type?: "button" | "submit"; className?: string;
}) {
  const styles = {
    solid: "bg-ink text-paper hover:bg-ink-soft",
    outline: "border border-ink text-ink hover:bg-ink/5",
    danger: "border border-stamp-red text-stamp-red hover:bg-stamp-red/5",
    quiet: "text-muted hover:text-ink underline-offset-4 hover:underline",
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center gap-2 rounded-[3px] px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles[variant]} ${className}`}>
      {children}
    </button>
  );
}

// The logo: a notice pinned to the board, with a green check stamp. Same drawing as app/icon.svg.
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <rect x="2" y="2" width="60" height="60" rx="12" fill="#ece6d8" stroke="#1d1b17" strokeWidth="3" />
      <g transform="rotate(-6 32 34)">
        <rect x="14" y="16" width="36" height="40" rx="1.5" fill="#fbf8f1" stroke="#1d1b17" strokeWidth="3.5" />
        <line x1="21" y1="30" x2="43" y2="30" stroke="#1d1b17" strokeWidth="3.5" strokeLinecap="round" />
      </g>
      <circle cx="32" cy="16" r="6.5" fill="#b8322a" stroke="#1d1b17" strokeWidth="3" />
      <circle cx="45" cy="47" r="12" fill="#fbf8f1" stroke="#2f6b2a" strokeWidth="3.5" />
      <path d="M40 47.4 L43.6 51 L50 43.8" fill="none" stroke="#2f6b2a" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
