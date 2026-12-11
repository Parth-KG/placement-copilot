# Demo video: script and recording plan

Target: about 3:45 (the limit is 2 to 5 minutes). Face cam visible **the whole time**.
Style: product-launch feel. Bold animated title scenes, a tight live demo, smooth zooms, soft music.

## Setup (once, about 20 minutes)

1. **Recorder:** [Cap](https://cap.so) (free, open source, macOS) in Studio mode, or Screen Studio if you have it.
   Both add a round face-cam bubble, auto-zoom on clicks and a smooth cursor.
   - Camera bubble: bottom-right, medium size, and keep it on for every scene. The scenes leave that corner empty.
   - Record the full screen at 1080p. Turn on auto-zoom for the demo part.
2. **Scenes:** open `video/scenes.html` in Chrome and press **F** for full screen, then **H** to hide the key hint.
   Use **→** for the next scene and **R** to replay one. Each scene animates in about 3 seconds, so let it finish before you talk over it.
3. **App:** open the live Vercel URL in a second full-screen Chrome window (wake the Render backend first by opening `/health`).
   Use a clean tracker, zoom the browser to 110%, and hide the bookmarks bar.
4. **Sound:** a quiet room, earphones with a mic or the laptop mic close by. Add music later at about 10% volume
   (YouTube Audio Library or Pixabay Music: search "corporate tech" or "inspiring").
5. Do a 20-second test recording and check the audio level before the real take.

Record in one take if you can, switching between the scenes window and the app with Cmd+Tab.
If you fumble, pause for two seconds and restart the sentence; cut it later in Cap's editor.

## Script

| Time | On screen | Say (in your own words) |
|---|---|---|
| 0:00 to 0:20 | Scene 1: "9 notices." | "In one week of December I got nine placement notices. Each one hides the CTC, the bond, the cut-offs and the deadline somewhere different. Miss one deadline, or sign up for a bonded sales job by mistake, and it costs you." |
| 0:20 to 0:35 | Scene 2: title | "So I built Placement Copilot. You paste a notice and an agent does the rest, but it asks before it acts." |
| 0:35 to 1:00 | Scene 3: pipeline | "It's an agent, not a single prompt. It extracts the notice into a strict schema, checks eligibility with fixed rules, researches the company, scores the fit, checks my tracker for clashing test dates, and only then asks my permission to save anything." |
| 1:00 to 1:05 | Scene 4: "Let's run it." | "Let's run it." |
| 1:05 to 2:20 | **App** | Click **Red flags**, then **Run agent**. Narrate the timeline as it streams: "Each step streams live. Here it read the notice... the eligibility table is computed in code... research and the clash check ran in the same step... and the fit score is negative: a 24-month bond, unpaid training, and it's really a sales role." Then run **Good fit**: "This one I'm eligible for, so it asks to add it to my tracker. Nothing has been written yet. I approve... it proposes a reminder for the deadline... approve, and I get a calendar file." Point at the tracker panel: "That tracker is a separate MCP server backed by Postgres." Finally click **Prompt injection** and run it for 5 seconds: "This notice tries to tell the AI to mark me eligible. The app flags it, and the tool can't be tricked, because eligibility never comes from the model." Press **Stop** to show the stop button. |
| 2:20 to 3:05 | Scene 5: code | "The part I like most is where the approval gate lives. When the model asks to write, the server stores a pending action with an id and pauses. Only the approve call with that id runs it, once, with the arguments the server stored. The browser can't replay it or change it. Hiding a button in the UI wouldn't be a real gate." |
| 3:05 to 3:35 | Scene 6: decision | "One decision I made on purpose: eligibility is plain Python, not a prompt. A model can round 59.4 up to 60 or miss that IT means Information Technology, and a wrong 'eligible' is the expensive mistake. Code gives the same answer every time, with a reason, and it's unit-tested. I use the LLM where judgement helps: reading messy text and scoring fit." |
| 3:35 to 3:50 | Scene 7: stack | "Next.js and TypeScript on Vercel, FastAPI streaming events, Groq's gpt-oss models, MCP for the tracker, Postgres on Neon, Langfuse tracing every call, and 31 tests." |
| 3:50 to 4:05 | Scene 8: outro | "What's next: reading scanned PDFs, and pulling notices straight from my inbox. Thanks for watching." |

## Edit and export

- In Cap: trim the start and end, cut fumbles, check that zooms land on the timeline and approval card, then add the music track.
- Optional: turn on auto captions; viewers often watch muted.
- Export MP4 at 1080p, 30 fps.
- Upload to Google Drive, then Share > General access > **Anyone with the link: Viewer**. Open the link in a private window to check it plays.

## Checklist before submitting

- [ ] Face cam visible in every second
- [ ] Shows the working app, one piece of code, and one decision with its trade-off
- [ ] Between 2 and 5 minutes
- [ ] Drive link opens in a private window
