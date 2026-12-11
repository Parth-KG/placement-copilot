// Talks to the FastAPI backend. Streams are read with fetch (not EventSource),
// because EventSource cannot send a POST body and cannot be aborted cleanly.

import type { AgentEvent, Application } from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function readEventStream(res: Response, onEvent: (e: AgentEvent) => void) {
  if (!res.ok || !res.body) {
    const detail = await res.json().then((j) => j.detail).catch(() => res.statusText);
    throw new Error(typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // Server-Sent Events are separated by a blank line.
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const chunk of chunks) {
      const line = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (line) onEvent(JSON.parse(line.slice(6)));
    }
  }
}

export async function startRun(noticeText: string, onEvent: (e: AgentEvent) => void, signal: AbortSignal) {
  const res = await fetch(`${API_URL}/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ notice_text: noticeText }),
    signal,
  });
  await readEventStream(res, onEvent);
}

export async function decide(actionId: string, approved: boolean, onEvent: (e: AgentEvent) => void, signal: AbortSignal) {
  const res = await fetch(`${API_URL}/actions/${actionId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approved }),
    signal,
  });
  await readEventStream(res, onEvent);
}

export async function stopRun(runId: string) {
  await fetch(`${API_URL}/runs/${runId}/stop`, { method: "POST" }).catch(() => undefined);
}

export async function listTracker(): Promise<Application[]> {
  const res = await fetch(`${API_URL}/tracker`);
  if (!res.ok) throw new Error("Could not load the tracker");
  return (await res.json()).applications;
}
