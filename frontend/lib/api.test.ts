import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteNote, startRun, updateNote } from "./api";
import type { AgentEvent } from "./types";

// The stream reader: what happens with the odd streams a real network produces.

function streamOf(...chunks: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) { for (const ch of chunks) c.enqueue(new TextEncoder().encode(ch)); c.close(); },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

async function run(res: Response, noteEdits: Record<string, string> = {}) {
  const fetchMock = vi.fn().mockResolvedValue(res);
  vi.stubGlobal("fetch", fetchMock);
  const events: AgentEvent[] = [];
  await startRun("notice", null, noteEdits, (e) => events.push(e), new AbortController().signal);
  return { events, init: fetchMock.mock.calls[0][1] as RequestInit };
}

const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
const CUT = "The connection closed before the run finished. Please try again.";

afterEach(() => vi.unstubAllGlobals());

describe("startRun stream reader", () => {
  it("reads events split across chunks, ignores keep-alive lines and accepts \\r\\n", async () => {
    const { events } = await run(streamOf(
      'data: {"type":"run_star', 'ted","run_id":"r1"}\r\n\r\n',
      ": keep-alive\n\n",
      ev({ type: "done", status: "done", summary: "ok" }),
    ));
    expect(events.map((e) => e.type)).toEqual(["run_started", "done"]);
  });

  it("skips one bad event instead of ending the run", async () => {
    const { events } = await run(streamOf(ev({ type: "run_started", run_id: "r1" }), "data: {not json\n\n", ev({ type: "done", status: "done" })));
    expect(events.map((e) => e.type)).toEqual(["run_started", "done"]);
  });

  it("keeps a last event that has no blank line after it", async () => {
    const { events } = await run(streamOf(ev({ type: "run_started", run_id: "r1" }), 'data: {"type":"done","status":"done"}'));
    expect(events.at(-1)?.type).toBe("done");
  });

  it("says so when the stream ends without a final event", async () => {
    const { events } = await run(streamOf(ev({ type: "run_started", run_id: "r1" }), ev({ type: "step", step: 1, max_steps: 10 })));
    expect(events.at(-1)).toEqual({ type: "error", message: CUT });
  });

  it("does not call a pause for approval a cut connection", async () => {
    const { events } = await run(streamOf(ev({ type: "approval_required", action_id: "a1", tool: "tracker_add", args: {}, company: null })));
    expect(events.some((e) => e.type === "error")).toBe(false);
  });

  it("sends the browser id, and note edits only when there are some", async () => {
    const empty = await run(streamOf(ev({ type: "done", status: "done" })));
    expect(JSON.parse(String(empty.init.body))).not.toHaveProperty("note_edits");
    expect((empty.init.headers as Record<string, string>)["X-Browser-Id"]).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    const edited = await run(streamOf(ev({ type: "done", status: "done" })), { "a.md": "# A" });
    expect(JSON.parse(String(edited.init.body)).note_edits).toEqual({ "a.md": "# A" });
  });

  it("turns a refused request into a readable message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      detail: [{ loc: ["body", "profile", "ug_cgpa"], msg: "Input should be less than or equal to 10" }],
    }), { status: 422 })));
    await expect(startRun("n", null, {}, () => undefined, new AbortController().signal))
      .rejects.toThrow("CGPA: Input should be less than or equal to 10");
  });
});

describe("agent notes", () => {
  it("saves with PUT, the browser id and the markdown", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 7, company: "Acme", markdown: "# New" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await updateNote(7, "# New")).toEqual({ id: 7, company: "Acme", markdown: "# New" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/notes\/7$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ markdown: "# New" });
    expect((init.headers as Record<string, string>)["X-Browser-Id"]).toBeTruthy();
  });

  it("passes the server's message on for a note that is too long or not this browser's", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "Note too long (limit 20000 characters)." }), { status: 413 })));
    await expect(updateNote(7, "x")).rejects.toThrow("Note too long (limit 20000 characters).");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "No such note." }), { status: 404 })));
    await expect(deleteNote(7)).rejects.toThrow("No such note.");
  });

  it("deletes with DELETE", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await deleteNote(3);
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBe("DELETE");
  });
});
