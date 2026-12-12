"use client";

import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/lib/types";
import { Button, Card } from "./ui";

// The student the agent checks against. Same limits as the backend's Profile model,
// so a typo like CGPA 79.4 is caught here before a run instead of coming back as an error.
const NUMBERS = [
  { key: "batch", label: "Batch", min: 2000, max: 2040, step: 1 },
  { key: "ug_cgpa", label: "CGPA", min: 0, max: 10, step: 0.01 },
  { key: "x_percent", label: "Class X %", min: 0, max: 100, step: 0.1 },
  { key: "xii_percent", label: "Class XII %", min: 0, max: 100, step: 0.1 },
  { key: "active_backlogs", label: "Active backlogs", min: 0, max: 50, step: 1 },
] as const;

type Draft = Record<string, string>;

const toDraft = (p: Profile): Draft => ({
  name: p.name, branch: p.branch, batch: String(p.batch), ug_cgpa: String(p.ug_cgpa), x_percent: String(p.x_percent),
  xii_percent: String(p.xii_percent), active_backlogs: String(p.active_backlogs),
  preferences: p.preferences.join("\n"), dealbreakers: p.dealbreakers.join("\n"),
  skills: (p.skills ?? []).join("\n"),
});

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function validate(d: Draft): { profile?: Profile; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (d.name.trim().length > 60) errors.name = "60 characters at most";
  if (!d.branch.trim()) errors.branch = "Enter your branch";
  else if (d.branch.trim().length > 60) errors.branch = "60 characters at most";
  const nums: Record<string, number> = {};
  for (const f of NUMBERS) {
    const v = Number(d[f.key]);
    if (d[f.key].trim() === "" || Number.isNaN(v)) errors[f.key] = "Enter a number";
    else if (v < f.min || v > f.max) errors[f.key] = `Between ${f.min} and ${f.max}`;
    else if (f.step === 1 && !Number.isInteger(v)) errors[f.key] = "Whole number";
    nums[f.key] = v;
  }
  for (const key of ["preferences", "dealbreakers", "skills"] as const) {
    const l = lines(d[key]);
    const most = key === "skills" ? 30 : 8;
    if (l.length > most) errors[key] = `${most} lines at most`;
    else if (l.some((x) => x.length > 120)) errors[key] = "Each line 120 characters at most";
  }
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    profile: {
      name: d.name.trim() || "Student", branch: d.branch.trim(), batch: nums.batch, ug_cgpa: nums.ug_cgpa,
      x_percent: nums.x_percent, xii_percent: nums.xii_percent, active_backlogs: nums.active_backlogs,
      preferences: lines(d.preferences), dealbreakers: lines(d.dealbreakers), skills: lines(d.skills),
    },
  };
}

export function ProfileCard({ profile, isDemo, disabled, editSignal = 0, onSave, onReset }: {
  profile: Profile | null; isDemo: boolean; disabled: boolean;
  // Goes up by one each time the page asks to open the editor ("Change" next to the notice).
  editSignal?: number;
  onSave: (p: Profile) => void; onReset: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editSignal === 0 || !profile) return;
    setDraft((d) => d ?? toDraft(profile));
    setErrors({});
    boxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    // Only a new request opens the editor, not a profile change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editSignal]);

  const edit = () => { if (profile) { setDraft(toDraft(profile)); setErrors({}); } };
  const save = () => {
    if (!draft) return;
    const r = validate(draft);
    setErrors(r.errors);
    if (r.profile) { onSave(r.profile); setDraft(null); }
  };
  const set = (key: string, value: string) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setErrors((e) => { const { [key]: _drop, ...rest } = e; return rest; });
  };

  const action = !draft && profile
    ? <button onClick={edit} disabled={disabled} className="font-mono text-[11px] text-muted underline underline-offset-4 hover:text-ink disabled:opacity-40">Edit</button>
    : null;

  return (
    <div ref={boxRef}>
    <Card title={isDemo ? "Your profile (demo)" : "Your profile"} action={action}>
      {!profile && <p className="text-sm text-faint">Loading the profile. If the server was asleep, this takes about a minute.</p>}

      {profile && !draft && (
        <div className="text-sm">
          <p className="font-medium">{profile.name} <span className="font-normal text-muted">· {profile.branch} · {profile.batch}</span></p>
          <p className="mt-1 font-mono text-[12px] text-ink-soft">
            CGPA {profile.ug_cgpa} · X {profile.x_percent}% · XII {profile.xii_percent}% · {profile.active_backlogs} backlog{profile.active_backlogs === 1 ? "" : "s"}
          </p>
          {(profile.skills ?? []).length > 0 && (
            <p className="mt-2 text-xs text-muted"><span className="font-mono text-faint">Skills:</span> {(profile.skills ?? []).join(", ")}</p>
          )}
          {profile.dealbreakers.length > 0 && (
            <p className="mt-2 text-xs text-muted"><span className="font-mono text-faint">Dealbreakers:</span> {profile.dealbreakers.join("; ")}</p>
          )}
          {!isDemo && <button onClick={onReset} disabled={disabled} className="mt-3 font-mono text-[11px] text-faint underline underline-offset-4 hover:text-ink disabled:opacity-40">Use the demo profile again</button>}
        </div>
      )}

      {draft && (
        <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" error={errors.name}><input value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={60} className={INPUT} /></Field>
            <Field label="Branch" error={errors.branch}><input value={draft.branch} onChange={(e) => set("branch", e.target.value)} maxLength={60} className={INPUT} /></Field>
            {NUMBERS.map((f) => (
              <Field key={f.key} label={f.label} error={errors[f.key]}>
                <input type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} value={draft[f.key]}
                  onChange={(e) => set(f.key, e.target.value)} className={`${INPUT} font-mono`} />
              </Field>
            ))}
          </div>
          <Field label="Skills (one per line)" error={errors.skills}>
            <textarea rows={4} value={draft.skills} onChange={(e) => set("skills", e.target.value)} className={`${INPUT} resize-y`} />
          </Field>
          <Field label="What you want (one per line)" error={errors.preferences}>
            <textarea rows={3} value={draft.preferences} onChange={(e) => set("preferences", e.target.value)} className={`${INPUT} resize-y`} />
          </Field>
          <Field label="Dealbreakers (one per line)" error={errors.dealbreakers}>
            <textarea rows={3} value={draft.dealbreakers} onChange={(e) => set("dealbreakers", e.target.value)} className={`${INPUT} resize-y`} />
          </Field>
          <p className="text-xs text-faint">Marks and branch only. Saved in this browser and sent with each run.</p>
          <div className="flex gap-2">
            <Button type="submit" variant="solid" className="px-3 py-1.5">Save</Button>
            <Button variant="outline" className="px-3 py-1.5" onClick={() => { setDraft(null); setErrors({}); }}>Cancel</Button>
          </div>
        </form>
      )}
    </Card>
    </div>
  );
}

const INPUT = "w-full rounded-[3px] border border-rule bg-white/60 px-2 py-1.5 text-sm outline-none focus:border-ink";

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[11px] text-faint">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-stamp-red">{error}</span>}
    </label>
  );
}
