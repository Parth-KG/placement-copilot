<img src="frontend/app/icon.svg" width="72" alt="Placement Copilot logo: a pinned note with a green check stamp">

# Placement Copilot

[![CI](https://github.com/Parth-KG/placement-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/Parth-KG/placement-copilot/actions/workflows/ci.yml)

An AI agent that turns a messy campus placement notice into a decision.
Paste the notice and it extracts the details, checks your eligibility with fixed rules,
reads your own notes and then the web about the company, scores the fit, checks for date clashes,
and then **asks your permission** before it adds the role to your tracker or sets a deadline reminder.
The agent advises; you decide.

- **Live app:** https://placement-copilot-iota.vercel.app
- **API:** https://placement-copilot-api-y11k.onrender.com (docs at `/docs`). The free tier sleeps: the first request after a while takes about a minute.
- **Demo video:** https://drive.google.com/file/d/1g7dqaSsCc2xNObCDfphYgwMtDDhcdU_p/view?usp=sharing (about 4.5 minutes)

## Why this exists

A final-year student gets 5 to 15 placement notices a week as PDFs, mails and WhatsApp
forwards. Each hides the CTC, bond, cut-offs, deadline and test date in different places.
Missing a deadline, or registering for a bonded sales job by mistake, is costly. In my own
week of 2 to 9 Dec I had at least ten of them (the eval below uses ten).

## What the agent does

| Step | Tool | How |
|---|---|---|
| 1 | `extract_notice` | LLM (gpt-oss-20b) with Groq strict JSON schema into a Pydantic model. Missing fields stay null, never guessed. |
| 2 | `check_eligibility` | **Plain Python rules**, not the LLM. Pass, fail or "not stated" per rule, with a reason. Also matches the skills the notice asks for against your profile, in code ("2 of 3, missing Django"); that part is information only and never changes eligibility. |
| 2 | `search_knowledge` | BM25 search over my markdown notes (policy, glossary, red flags, past drives) and notes the agent saved earlier. |
| 2 | `research_company` | Tavily web search; keeps only pages that name the company; returns snippets with URLs. |
| 2 | `tracker_conflicts` | MCP tool: tests or drives on the same or the next day. |
| 3 | `score_fit` | LLM (gpt-oss-120b): -100 to +100 with must-haves and red flags (bond, sales role, unpaid training). |
| 4 | `tracker_add` | MCP tool, **needs approval**. Refuses duplicates. On success, saves a markdown note about the company. |
| 5 | `reminder_create` | MCP tool, **needs approval**; returns an `.ics` calendar file. |
| 6 | summary | The model's final answer, cleaned up in code (no dashes, no default 23:59 times). |
| You | Add to tracker anyway | Your button, not the agent's. If the agent did not propose an add (score below -30, or not eligible), you can still track the role; the note on it says it was against the agent's advice. |

The model decides which tool to call and when. Steps marked 2 run together in one step.
If the model tries to finish before the plan is done (seen live: it skipped the clash check and
asked "shall I add this?" in text), a completion check in code reminds it which steps are missing (at most once per step). If it skipped the web research, it is also asked to score again.
A full run is 7 to 9 of the 10 allowed steps.

## Architecture

```mermaid
flowchart LR
  UI["Next.js + TypeScript<br/>(Vercel)"] -- "POST /runs, /actions/{id}, /runs/{id}/track<br/>Server-Sent Events, X-Browser-Id" --> API["FastAPI<br/>(Render, Docker)"]
  API --> Loop["Agent loop<br/>step limit 10"]
  Loop -- "tool calls" --> Groq["Groq<br/>gpt-oss-120b / 20b"]
  Loop --> Elig["Eligibility rules<br/>(plain Python)"]
  Loop --> Tavily["Tavily search"]
  Loop --> KB["Knowledge base<br/>markdown + BM25"]
  Loop -- "MCP over stdio" --> MCP["Tracker MCP server"]
  MCP --> DB[("Postgres (Neon)<br/>SQLite locally")]
  Loop -. traces .-> LF["Langfuse"]
```

- `backend/app/agent.py`: the agent loop, tool registry, server-side approval gate.
- `backend/app/tracker_server.py`: MCP server (official `mcp` SDK) with `tracker_add`, `tracker_list`, `tracker_conflicts`, `reminder_create`, `note_save`, `notes_list`, `note_update`, `note_delete`.
- `backend/app/knowledge.py` and `backend/knowledge/`: the markdown knowledge base and BM25 search.
- `backend/app/mcp_tracker.py`: the agent's MCP client.
- `backend/app/main.py`: FastAPI, SSE streaming, rate limit, and the routes: `POST /runs`, `POST /actions/{id}`,
  `POST /runs/{id}/stop`, `POST /runs/{id}/track`, `GET /tracker`, `GET /knowledge`, `PUT /notes/{id}`,
  `DELETE /notes/{id}`, `GET /profile`, `GET /health`.
- `backend/app/eligibility.py` (fixed rules) and `skills.py` (skill matching), both plain code.
- `backend/app/guardrails.py`, `llm.py`, `observability.py`, `models.py`, `profile.py`, `tools/` (extract, research, score).
- `frontend/`: Next.js App Router, TypeScript, Tailwind, Motion. `lib/api.ts` reads the event stream and sends
  the browser id; `lib/view.ts` turns events into the screen; `lib/useAgentRun.ts` and `lib/useNoteEdits.ts` hold
  the run and the notes state. Components: verdict, agent log, approval card,
  results, profile form, notes box (react-markdown with remark-gfm for the preview, no raw HTML), tracker.
  A few small animation components are adapted from React Bits (MIT + Commons Clause, credited in each file).

### Repository layout

```
backend/        FastAPI API, agent loop, tools, MCP tracker server, Dockerfile (Render builds from here)
  app/          the application code (agent.py, main.py, eligibility.py, skills.py, knowledge.py, ...)
  knowledge/    the curated markdown notes the agent searches
  tests/        pytest suite (offline)
  scripts/      smoke_extract.py: one real extraction call, for a quick manual check
frontend/       Next.js app (Vercel builds from here); lib/ has the event-stream code and its tests
eval/           run_eval.py and the scores; the real notices stay private and are not in the repo
.github/        CI: backend and frontend tests on every push
render.yaml     Render blueprint for the backend
.env.example    every setting the backend reads, without values
```

### Events streamed to the browser

`run_started`, `warning` (injection tripwire), `step`, `tool_call`, `tool_result`,
`approval_required`, `note` (completion check), `done`, `error`. A `tool_result` for an action
the student rejected carries `rejected: true`. While the agent waits on the model, the server sends a
`: keep-alive` comment every 15 seconds so proxies do not cut the stream. The UI shows them as a live timeline and renders
the eligibility table, fit card, clash warning and approval card from tool results.

## Key decisions

**Custom agent loop instead of LangGraph or the OpenAI Agents SDK.**
The loop is about 150 lines: call the model, run the tools it asks for, feed results back,
stop at 10 steps. I can explain and change every line live, and there is no hidden framework
state. Trade-off: no built-in checkpointing, retries per node or graph visualisation; for a
9-tool agent those are not worth the extra layer.

**Eligibility is plain Python, not the LLM.**
It is number and list comparison. A model can round 59.4 up to 60 or miss a branch alias, and
a wrong "eligible" is the expensive mistake. Code gives the same answer every time and a
reason per rule. The LLM is used where judgement is needed: reading messy text and scoring fit.

**The approval gate is enforced on the server.**
When the model asks for `tracker_add` or `reminder_create`, the server stores a pending action
with an id and pauses the run. Only `POST /actions/{id}` runs it, with the stored arguments,
and the id is deleted on use, so it cannot be replayed or forged. Hiding a button in the UI
would not be a gate. The gate stops the agent from writing on its own; it does not stop you. When the
agent advises against a role, "Add to tracker anyway" (`POST /runs/{id}/track`) adds it on your click,
after the run has finished, once, only from the browser that started the run, with facts from the run's
state.

**Tools read facts from server state, not from model arguments.**
`check_eligibility` and `score_fit` take no arguments: they read the extracted notice from the
run's state. The model chooses *which* tool and *when*, but cannot pass in edited marks or
cut-offs, even if a notice tries to talk it into that.

**MCP for the tracker.**
The tracker is a clean boundary with its own process and schema. The same server works from
any MCP client with no extra code (config below).

**Groq with two model sizes.**
gpt-oss-20b for extraction (fast, cheap, a narrow task) and gpt-oss-120b for planning and fit
scoring (needs more judgement). Groq's latency keeps the streamed demo snappy.

**A markdown knowledge base, searched before the web.**
Web search for a campus company is noisy: for small or similarly named firms it returns pages
about a different company, and the scorer used to quote them. So the agent first searches
markdown notes: curated files in `backend/knowledge/` (placement policy, glossary, red flags,
seniors' notes on past drives) plus notes it saved itself after an approved add. The scorer is
told to trust notes over the web and to name the file. Search is BM25 over heading-sized chunks:
with tens of short files, keyword search is enough, needs no embedding API, and every score can
be explained. Agent-written notes live in Postgres through the MCP server, because Render's disk
is wiped on each deploy, so they are rows of markdown text, not files on disk. The student can read, edit, delete and
download them in the notes box; an edit is used from the next run, and only the browser that owns a note can change it.
Trade-off: BM25 misses synonyms ("stipend" vs "monthly pay"); with
hundreds of notes I would add embeddings and keep BM25 as a hybrid.

**No login, so everything is scoped to the visitor's browser.**
The browser makes a random id once and sends it with every request (`X-Browser-Id`). Each id has its own
tracker, reminders and saved notes: every tracker row has an `owner`, every MCP tool filters by it, and the
agent adds the owner from the run, never from the model. An action can only be approved by the browser that
started the run. The profile form and edits to the note files (raw markdown next to its preview) live in the browser and are
sent with each run; the server checks them (CGPA 0 to 10, only existing note files, size limits) and stores
nothing, so one visitor never changes what another sees. An edited file is marked "(your edit)" wherever it is
used. Edits to the notes the agent saved are stored on the server, under that browser's id. Trade-offs: the id is a hard-to-guess key, not a password (anyone who has it sees that tracker), and
nothing follows you to another device. Tables made before owners existed get the column on startup
(`add_owner_column`); anything bigger would need a real migration tool such as Alembic.

**Strict structured outputs plus validation.**
Groq's strict JSON schema mode needs every field required, `additionalProperties: false` and
nullable types as `["x", "null"]`; `to_strict_schema()` rewrites Pydantic's schema to match.
Output is validated again with Pydantic; on failure the model gets the error and one retry. Groq also checks the
schema itself and answers 400 when the model breaks it; that rejection gets the same single retry.

## Guardrails

- Notice text is wrapped in `<notice>` tags; the prompt says it is data, never instructions.
- A phrase tripwire flags text like "ignore previous instructions" and the UI shows a warning.
  This is a signal, not the defence: the defence is the server-side gate plus tools that
  ignore model-supplied facts.
- `score_fit` never sees the raw notice, only extracted fields.
- Tool errors go back to the model as structured errors; model failures end the run with a clear error.
- 10-step limit, 30 s model timeout with 2 retries, notice length cap, a run limit per hour (20 by default, 60 on
  the live app; see Known limitations for why it is shared). A provider rate limit stops the run with a plain message.
- The profile holds only branch, batch, marks, preferences and skills; extra fields (a phone number, say) are refused.
- Only the browser that owns a saved note, a run or a pending action can change, stop or approve it.
- Edited notes are the visitor's own input and only reach their own run. They are trusted like notes, so a
  visitor could write instructions into one, but only to their own run, and every write still needs approval.

## Run locally

```bash
cp .env.example .env            # add GROQ_API_KEY; TAVILY, DATABASE_URL, LANGFUSE are optional

cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest -q                       # offline, no keys needed (frontend: npm test)
uvicorn app.main:app --reload   # http://localhost:8000
python -m scripts.smoke_extract path/to/notice.txt   # optional: one real extraction call (needs GROQ_API_KEY)

cd ../frontend
cp .env.example .env.local      # NEXT_PUBLIC_API_URL=http://localhost:8000
npm install && npm run dev      # http://localhost:3000
```

### Use the tracker from any MCP client

Most desktop MCP clients take a config like this:

```json
{
  "mcpServers": {
    "placement-tracker": {
      "command": "/full/path/to/backend/.venv/bin/python",
      "args": ["-m", "app.tracker_server"],
      "cwd": "/full/path/to/backend"
    }
  }
}
```

## Deploy

- **Database:** create a Neon project; copy its connection string into `DATABASE_URL`.
- **Backend (Render):** New > Blueprint, pick this repo (`render.yaml`), then set the secret env vars.
- **Frontend (Vercel):** import the repo, root directory `frontend`, set `NEXT_PUBLIC_API_URL` to the Render URL.
  Then add the Vercel URL to `FRONTEND_ORIGINS` on Render.

## Tests and evals

`cd backend && pytest -q`: 70 tests, offline (a scripted fake model; the real MCP server runs in-process).
`cd frontend && npm test`: vitest tests for how the screen reads the event stream (events split across chunks,
keep-alive lines, one bad event skipped, a stream cut before the end reported, a rejected action shown as skipped)
and for the notes editor. CI runs both suites and the frontend typecheck on every push.

- Eligibility edge cases: CGPA x10, CGPA cut-offs, "60% throughout", exact cut-off, branch aliases, batch, backlogs.
- Approval gate: nothing is written before approval; an action cannot be approved twice; a made-up id fails; rejection writes nothing.
- Add to tracker anyway: works on a role the agent scored -80, only after the run has finished, only once, only from the browser that started the run, and adds the reminder.
- Agent loop: step limit, unknown tool, bad arguments, tool used out of order, model timeout, Stop.
- MCP server: tools listed, each owner sees only their own rows, clashes, duplicates and notes, and can edit or delete only their own notes (never empty), old tables get the owner column, add/list, same-day and next-day clashes (test dates only; a registration deadline never clashes), `.ics` output, bad arguments.
- API: SSE format, keep-alive comments during long waits, 404 for unknown actions, empty and oversized notices, rate limit, the student's own profile changes the verdict, bad profiles (CGPA 79.4, XII 120, a phone field, long text) are refused before a run, an edited note is used for that run only, one browser cannot see another's tracker or approve its action, an edited agent note is used on the next run (another browser gets a 404), bad browser ids are refused, and edits to unknown files (`../.env`) or oversized notes are refused.
- Structured output: strict schema rules, retry once, give up after two; Groq's own schema rejection (HTTP 400) is retried the same way.
- Eligibility: course names (B.Tech, BCA, MBA) are never treated as branches.
- Skills: matched in code with aliases and plurals ("REST APIs" and "rest api", "ML" and "Machine learning"), "Java" is not "JavaScript", a missing skill never changes eligibility, and the match reaches the scorer as a fact.
- Knowledge base: chunking keeps the title, BM25 ranks the right section, an approved add saves a note that the next run retrieves, note files are still searched if the database fails, duplicates are refused, web hits about other companies are dropped.
- Completion check: an agent that stops early is reminded once per missing step, including skipped research (then a new score) and the reminder after an approved add.

### Extraction eval on real notices

`eval/run_eval.py` runs the real extractor on 10 real placement notices from my college (2 to 9 Dec 2026),
3 times each because the model is not deterministic, and compares 17 fields with an answer key:
CTC, stipend, bond, deadline, test dates, every cut-off, branches, batches, company, work mode and links.
It also checks whether the fixed eligibility rules reach the same verdict from the model's output as from the
answer key, and counts invented values (the notice says nothing, the model filled something in).

The notices are real college emails, so they stay out of the repo (`eval/notices/` is gitignored). The script
and the scores are here. The 10 were picked to be different: a bond with a penalty, an "up to" CTC, a garbled
table, a forwarded email thread, a deadline with a time, a deadline that only says "Today, EOD", a notice I am
not eligible for, and so on. An AI chat drafted the answer key; I checked every answer against the notice.

| | Run 1 (before fixes) | Run 2 | Run 3 (final) |
|---|---|---|---|
| All fields | 88% (449/510) | 94% (481/510) | **98% (502/510)** |
| Money (CTC, stipend) | 93% | 93% | 100% |
| Bond | 83% | 97% | 100% |
| Dates | 87% | 97% | 100% |
| Cut-offs and backlogs | 91% | 97% | 100% |
| Branches and batches | 78% | 90% | 95% |
| Eligibility verdict matches | 73% (22/30) | 87% (26/30) | **97% (29/30)** |
| Invented values | 19 of 306 | 4 of 306 | 5 of 306 |
| Failed extractions | 2 of 30 | 1 of 30 (rate limit) | 0 of 30 |

Full reports: `eval/results_before_fixes.md`, `eval/results_run2.md`, `eval/results.md`.
After adding skill extraction (a new field), one more run per notice checked that nothing else broke: 98% of
fields (167/170) and the same eligibility verdict in 10 of 10 (`eval/results_after_skills.md`).

What the first run found, and how each was fixed:

- **A wrong eligibility verdict.** "Eligible Courses: B.Tech & BCA" came back as the branch list, so an IT
  student was told they were not eligible. Fixed in the eligibility code, not the prompt: course names are
  ignored as branches. In run 3 the model still did this 2 times out of 3 on another notice, and the verdict
  was right anyway.
- **Extraction crashes.** The model wrote `null` where a list must be; Groq rejected it with a 400 error, which
  skipped our retry. Now that rejection is retried with the error shown to the model.
- **An invented deadline.** "Registration Deadline: Today, EOD" became the date the eval ran. A deadline with
  no date now stays empty.
- **A bond read too short.** "Internship period + 1 year" (6 to 8 month internship) was read as 12 months, which
  would pass a "no bond over 12 months" rule. It is now 18.
- Smaller rules: "preferred" is not a requirement, a joining date is not a batch, how the drive is held is not
  the work mode. Two of these made run 2 worse elsewhere (probation pay and office-based work mode were lost),
  which run 3 fixed.

Be careful with these numbers: I changed the prompt three times using the same 10 notices, so run 3 is
optimistic. A fair score needs fresh notices the prompt has never seen. Mistakes still left in run 3: an
implied onsite role read as unknown (3 of 3), "2026 pass out preferred" read as a batch rule (1 of 3), and an
onsite work mode invented twice.

## Known limitations

- Text input only: scanned PDFs need OCR first.
- Behind Render's proxy, the run limit sees the proxy's addresses rather than each visitor's, so it works as a
  shared limit across visitors (set to 60 runs an hour). Reading the visitor's address from the header Render's
  proxy adds is the fix.
- Free tiers: Render sleeps when idle (about a minute to wake), and Groq and Tavily have rate limits. On Groq's free
  plan each model allows 200,000 tokens a day and 8,000 a minute; the agent model makes 7 to 9 calls per run, so a
  busy day can run out. When it does, the app stops the run and says so in plain words instead of retrying.
- Runs and pending approvals live in memory, so a restart drops an in-progress run (the tracker itself is in Postgres). Fine for one instance; several instances would need them in the database.
- No login: the profile, note edits and tracker belong to one browser (the demo profile is the default), so they
  do not follow you to another device.
- The injection tripwire is a phrase list and can be worded around (see Guardrails for what actually protects writes).
- Research filtering keeps pages that name the company and drops ones where the name is followed by another firm's word ("Velmora Consulting", "Velmora Exports" for "Velmora Systems"). A page that only says "Velmora" can still be about someone else. Notes in the knowledge base are the fix for companies that matter.
- The sample notices use fictional companies; their knowledge files are marked as demo notes.
- CGPA to percentage uses x10; some companies use other formulas, so the UI says so.
- Skill matching is a word match plus a short alias list (JS and JavaScript, ML and machine learning). It will miss
  looser matches (Django experience implying Python), and the eval does not score skill extraction yet.
- The schema has no field for rules like "graduation completed", age limits or excluded branches, so the eligibility check cannot apply them (the ICICI notice in the eval needs graduates only; the app says eligible).
- None of the 10 eval notices has a CGPA cut-off; that path is covered by unit tests only.

## Future work

- **Fill the profile from a resume**, with a confirm screen before any run uses it. Not built: most resumes
  leave out Class X and XII marks and backlogs (the fields eligibility depends on), a wrong mark gives a wrong
  verdict, and a resume carries contact details that should not reach the model or the traces.
- A fresh set of notices the prompt has never seen, for an unbiased extraction score.
- Read skills from attachments (many notices only say "refer attachment"), and evaluate skill extraction the way
  the other fields are evaluated.
- Runs and approvals in Postgres instead of memory, so the API can run on more than one instance.

## How AI tools were used

I built this with an AI coding assistant, and I want to be straight about who did what. The idea was mine: I was already trying to make something like this for my own placement season. So were most of the features (the markdown knowledge base, the notes box, matching my skills against what a notice asks for, keeping the real notices private, and the rule that I get the final say on what goes in my tracker). The assistant wrote most of the code and almost all of the unit tests. It also proposed a lot of the technical design, like the custom agent loop, eligibility as plain Python instead of a prompt, and the approval gate living on the server. I picked between the options it gave me, pushed back when something felt wrong, and made sure I can explain every part.

My checking was mostly hands-on. After each change I ran the live app myself, and I ran the extraction eval on 10 real notices from my college. Both caught bugs the unit tests missed. The fit score is a judgement call, so I haven't formally evaluated it; eligibility is the part that has to be right, and that is plain code that matched my answer key in 29 of 30 eval runs.

The bug I remember best showed up on a live run. "Search my notes" failed with `Error executing tool notes_list` while every test was green. Why? The tests use SQLite, but production runs on Neon, and Neon closes connections that sit idle. The database pool was holding on to a dead one, so the first query after a quiet few minutes failed. The fix checks each connection before using it (`pool_pre_ping`), swaps out old ones (`pool_recycle`), and if the database still fails, notes search falls back to the markdown files instead of killing the whole step. The eval caught another one: the extractor read "Eligible Courses: B.Tech & BCA" as a list of branches and told an IT student they weren't eligible. That is fixed in the eligibility code now, not the prompt, so it can't come back.

I didn't take every suggestion, either way round. Resume upload was my idea and I dropped it for now: most resumes don't even have Class X and XII marks or backlogs, a wrong mark means a wrong verdict, and resumes carry phone numbers and addresses I don't want going to a model. When the assistant pointed out that one shared demo tracker would let visitors see each other's rows, it offered a README note or a tracker per browser. I went with the harder one. I also changed how decisions work. Originally the agent decided whether a badly scored role could be tracked at all; now it only advises. Skill matching went the other way: I first parked it under future work to protect the video timeline, then asked how small a minimal version could be, and built that the same morning, with the matching done in code so it gives the same answer every time.

That was my call.

Next time I'd test against the real database from the first day, build the eval at the start rather than the end, and keep an eye on API usage on free tiers. After that, a login, so the tracker follows me between my laptop and my phone.

## License

MIT, see [LICENSE](LICENSE).
