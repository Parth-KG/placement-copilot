import type { ReactNode } from "react";
import BorderGlow from "./reactbits/BorderGlow";

// A sheet of paper on the board. The border picks up a faint ink outline near the cursor.
export function Card({ title, icon, children, className = "", action }: {
  title: string; icon?: ReactNode; children: ReactNode; className?: string; action?: ReactNode;
}) {
  return (
    <div className={`rise ${className}`}>
      <BorderGlow backgroundColor="#fbf8f1" borderRadius={3} glowColor="35 18 12" glowIntensity={0.45}
        glowRadius={16} edgeSensitivity={35} coneSpread={22} fillOpacity={0.08}
        colors={["#1d1b17", "#5c5546", "#857d6c"]}>
        <section className="p-5">
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-rule pb-2">
            <h2 className="flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
              {icon}{title}
            </h2>
            {action}
          </div>
          {children}
        </section>
      </BorderGlow>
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
