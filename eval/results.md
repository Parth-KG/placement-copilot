# Extraction eval

10 real placement notices from my college (2 to 9 Dec 2026), 3 run(s) each, model `openai/gpt-oss-20b` on Groq. Run on 2026-12-11.
The notices are private (real college emails), so only the scores are here.
An answer key was drafted with an AI chat, then checked by me against each notice.

## By field group

| Group | Correct |
|---|---|
| Money | 100% (90/90) |
| Bond | 100% (30/30) |
| Dates | 100% (60/60) |
| Cut-offs | 100% (180/180) |
| Who can apply | 95% (57/60) |
| Other | 94% (85/90) |
| **All fields** | **98% (502/510)** |

## Other checks

- Eligibility verdict (fixed rules in code) same as with the answer key: 97% (29/30)
- Invented values (notice says nothing, model filled one in): 5 of 306 empty fields
- Extractions that failed after the retry: 0 of 30
- Time per extraction: median 16.3s, slowest 25.6s (Groq free tier allows 8,000 tokens a minute and each notice is about 2,600, so back-to-back calls wait inside the API client; a single run in the app is faster. Hard rate-limit errors are retried after 20s and not counted as mistakes)

## Mistakes

| Notice | Field | Expected | Got | Runs wrong |
|---|---|---|---|---|
| 2 | allowed_batches | (empty) | 2026 | 1 of 3 |
| 2 | eligibility verdict | True | False | 1 of 3 |
| 2 | work_mode | null | onsite | 1 of 3 |
| 7 | work_mode | onsite | null | 3 of 3 |
| 9 | allowed_branches | (empty) | B.Tech, MBA | 2 of 3 |
| 9 | work_mode | null | onsite | 1 of 3 |
