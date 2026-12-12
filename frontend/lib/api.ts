// Talks to the FastAPI backend. Streams are read with fetch (not EventSource),
// because EventSource cannot send a POST body and cannot be aborted cleanly.

import type { AgentEvent, Application, Knowledge, Profile, SavedNote } from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// Same limit as MAX_NOTICE_CHARS in backend/app/main.py. The server checks it again and
// answers 413 with a clear message, so a mismatch only changes when the warning shows.
export const MAX_NOTICE_CHARS = 12000;
// Same limit as MAX_NOTE_CHARS in backend/app/main.py (per edited note file).
export const MAX_NOTE_CHARS = 20000;

// A random id for this browser, kept in localStorage. The server uses it to keep each visitor's
// tracker, runs and saved notes apart (X-Browser-Id). Without storage it lives for this page only.
let memoryId: string | null = null;
function browserId(): string {
  const make = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
    : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(""));
  try {
    let id = localStorage.getItem("pc-browser-id");
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) { id = make(); localStorage.setItem("pc-browser-id", id); }
    return id;
  } catch {
    return (memoryId ??= make());
  }
}
const headers = (json = false): HeadersInit =>
  json ? { "Content-Type": "application/json", "X-Browser-Id": browserId() } : { "X-Browser-Id": browserId() };

const FIELD_LABELS: Record<string, string> = {
  name: "Name", branch: "Branch", batch: "Batch", x_percent: "Class X %", xii_percent: "Class XII %",
  ug_cgpa: "CGPA", active_backlogs: "Active backlogs", preferences: "Preferences", dealbreakers: "Dealbreakers", skills: "Skills",
  notice_text: "Notice", note_edits: "Notes",
};

// FastAPI sends a string for our own errors and a list of field errors for a 422.
function errorText(detail: unknown, status: number): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.slice(0, 3).map((d) => {
      const loc: unknown[] = Array.isArray(d?.loc) ? d.loc : [];
      const field = loc.find((p): p is string => typeof p === "string" && p in FIELD_LABELS);
      const msg = String(d?.msg ?? "is not valid").replace(/^Value error, /, "");
      return field ? `${FIELD_LABELS[field]}: ${msg}` : msg;
    }).join(". ");
  }
  return `Request failed (${status})`;
}

// Parses one Server-Sent Event block. Returns null for anything that is not a usable event,
// so one bad chunk is skipped instead of ending the whole run.
function parseEvent(block: string): AgentEvent | null {
  const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
  if (!data) return null;
  try {
    const event = JSON.parse(data);
    return event && typeof event.type === "string" ? (event as AgentEvent) : null;
  } catch {
    console.warn("Skipped an event that was not valid JSON", data.slice(0, 200));
    return null;
  }
}

async function readEventStream(res: Response, onEvent: (e: AgentEvent) => void, signal: AbortSignal) {
  if (!res.ok || !res.body) {
    const detail = await res.json().then((j) => j.detail).catch(() => res.statusText);
    throw new Error(errorText(detail, res.status));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // A stream should end with "done" or "error", or pause on "approval_required".
  // If it just stops (a cut connection), say so instead of leaving the screen quiet.
  let ended = false;
  const emit = (event: AgentEvent) => {
    if (event.type === "done" || event.type === "error" || event.type === "approval_required") ended = true;
    onEvent(event);
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    // Events are separated by a blank line. Normalise \r\n so either line ending works.
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, "\n");
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const event = parseEvent(block);
      if (event) emit(event);
    }
  }
  // The stream can end without a final blank line: do not drop the last event.
  buffer += decoder.decode().replace(/\r\n?/g, "\n");
  const last = parseEvent(buffer.trim());
  if (last) emit(last);
  if (!ended && !signal.aborted) {
    onEvent({ type: "error", message: "The connection closed before the run finished. Please try again." });
  }
}

export async function startRun(noticeText: string, profile: Profile | null, noteEdits: Record<string, string>,
  onEvent: (e: AgentEvent) => void, signal: AbortSignal) {
  const body: Record<string, unknown> = { notice_text: noticeText };
  if (profile) body.profile = profile;
  if (Object.keys(noteEdits).length > 0) body.note_edits = noteEdits;
  const res = await fetch(`${API_URL}/runs`, {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify(body),
    signal,
  });
  await readEventStream(res, onEvent, signal);
}

export async function decide(actionId: string, approved: boolean, onEvent: (e: AgentEvent) => void, signal: AbortSignal) {
  const res = await fetch(`${API_URL}/actions/${actionId}`, {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify({ approved }),
    signal,
  });
  await readEventStream(res, onEvent, signal);
}

export async function stopRun(runId: string) {
  await fetch(`${API_URL}/runs/${runId}/stop`, { method: "POST", headers: headers() }).catch(() => undefined);
}

export async function listTracker(): Promise<Application[]> {
  const res = await fetch(`${API_URL}/tracker`, { headers: headers() });
  if (!res.ok) throw new Error("Could not load the tracker");
  return (await res.json()).applications;
}

export async function getDemoProfile(): Promise<Profile> {
  const res = await fetch(`${API_URL}/profile`, { headers: headers() });
  if (!res.ok) throw new Error("Could not load the demo profile");
  return res.json();
}

// "Add to tracker anyway" after a finished run. The click is the student's approval.
// 409 means the server said no (already tracked, run not finished): the message says why.
export async function trackAnyway(runId: string): Promise<{ reminder: { ics?: string } | null }> {
  const res = await fetch(`${API_URL}/runs/${runId}/track`, {
    method: "POST", headers: headers(true), body: JSON.stringify({ reminder: true }),
  });
  if (!res.ok) {
    const detail = await res.json().then((j) => j.detail).catch(() => res.statusText);
    throw new Error(errorText(detail, res.status));
  }
  return res.json();
}

async function failWith(res: Response): Promise<never> {
  const detail = await res.json().then((j) => j.detail).catch(() => res.statusText);
  throw new Error(errorText(detail, res.status));
}

// Edit a note the agent saved. The server checks it belongs to this browser (404 if not),
// is not empty (422) and is not too long (413).
export async function updateNote(id: number, markdown: string): Promise<SavedNote> {
  const res = await fetch(`${API_URL}/notes/${id}`, { method: "PUT", headers: headers(true), body: JSON.stringify({ markdown }) });
  return res.ok ? res.json() : failWith(res);
}

export async function deleteNote(id: number): Promise<void> {
  const res = await fetch(`${API_URL}/notes/${id}`, { method: "DELETE", headers: headers() });
  if (!res.ok) await failWith(res);
}

export async function getKnowledge(): Promise<Knowledge> {
  const res = await fetch(`${API_URL}/knowledge`, { headers: headers() });
  if (!res.ok) throw new Error("Could not load your notes");
  return res.json();
}
