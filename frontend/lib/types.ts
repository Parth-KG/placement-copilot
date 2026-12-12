// Shapes of the events the backend streams (see backend/app/agent.py).

export type AgentEvent =
  | { type: "run_started"; run_id: string }
  | { type: "warning"; message: string; phrases: string[] }
  | { type: "note"; message: string }
  | { type: "step"; step: number; max_steps: number }
  | { type: "tool_call"; tool: string; args: string; call_id: string }
  | {
      type: "tool_result"; tool: string; ok: boolean; result: Record<string, unknown>; call_id: string;
      // Set when the student pressed Reject. ok is false too, but this is a choice, not a failure.
      rejected?: boolean;
    }
  | { type: "approval_required"; action_id: string; tool: string; args: Record<string, unknown>; company: string | null }
  | { type: "done"; status: "done" | "cancelled"; summary?: string }
  | { type: "error"; message: string };

export type RuleResult = { rule: string; status: "pass" | "fail" | "not_stated"; reason: string };
// Skills the notice asks for, split into the ones the student has and does not have.
// Computed in code by the backend. Information only: it never changes `eligible`.
export type SkillMatch = { required: string[]; matched: string[]; missing: string[] };
export type Eligibility = { eligible: boolean; rules: RuleResult[]; notes: string[]; skills?: SkillMatch };

export type Notice = {
  company: string;
  roles: string[];
  ctc_lpa_min: number | null;
  ctc_lpa_max: number | null;
  stipend_per_month: number | null;
  bond_months: number | null;
  bond_text: string | null;
  locations: string[];
  work_mode: string | null;
  registration_deadline: string | null;
  test_dates: string[];
  rounds: string[];
  required_skills?: string[];
};

export type Fit = {
  score: number;
  must_haves_met: string[];
  must_haves_missed: string[];
  red_flags: string[];
  summary: string;
};

export type Research = { query: string; hits: { title: string; url: string; snippet: string }[]; note?: string };
export type KnowledgeHit = { source: string; heading: string; text: string; score: number };
export type Conflict = { date: string; clashes_with: string; clash_date: string; kind: string };

export type Application = {
  id: number;
  company: string;
  role: string;
  registration_deadline: string | null;
  test_dates: string[];
  status: string;
};

// The student, as the backend's Profile model (backend/app/models.py). Marks and branch only.
export type Profile = {
  name: string;
  branch: string;
  batch: number;
  x_percent: number;
  xii_percent: number;
  ug_cgpa: number;
  active_backlogs: number;
  preferences: string[];
  dealbreakers: string[];
  skills: string[];
};

// GET /knowledge: the note files (editable in this browser) and the notes the agent saved (read-only).
export type Knowledge = {
  files: { path: string; markdown: string }[];
  saved_notes: SavedNote[];
};

// A note the agent wrote after an approved add. This browser can edit or delete its own.
export type SavedNote = { id: number; company: string; markdown: string };
