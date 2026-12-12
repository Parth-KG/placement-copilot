# Extraction eval

10 real placement notices from my college (2 to 9 Dec 2026), 1 run(s) each, model `openai/gpt-oss-20b` on Groq. Run on 2026-12-12.
The notices are private (real college emails), so only the scores are here.
An answer key was drafted with an AI chat, then checked by me against each notice.

## By field group

| Group | Correct |
|---|---|
| Money | 100% (30/30) |
| Bond | 100% (10/10) |
| Dates | 100% (20/20) |
| Cut-offs | 100% (60/60) |
| Who can apply | 100% (20/20) |
| Other | 90% (27/30) |
| **All fields** | **98% (167/170)** |

## Other checks

- Eligibility verdict (fixed rules in code) same as with the answer key: 100% (10/10)
- Invented values (notice says nothing, model filled one in): 1 of 102 empty fields
- Extractions that failed after the retry: 0 of 10
- Time per extraction: median 15.8s, slowest 49.0s (Groq free tier allows 8,000 tokens a minute and each notice is about 2,600, so back-to-back calls wait inside the API client; a single run in the app is faster. Hard rate-limit errors are retried after 20s and not counted as mistakes)

## Mistakes

| Notice | Field | Expected | Got | Runs wrong |
|---|---|---|---|---|
| 3 | work_mode | null | remote | 1 of 1 |
| 7 | work_mode | onsite | null | 1 of 1 |
| 8 | links | (link list) | (link list) | 1 of 1 |
