# Extraction eval

10 real placement notices from my college (2 to 9 Dec 2026), 3 run(s) each, model `openai/gpt-oss-20b` on Groq. Run on 2026-12-11.
The notices are private (real college emails), so only the scores are here.
An answer key was drafted with an AI chat, then checked by me against each notice.

## By field group

| Group | Correct |
|---|---|
| Money | 93% (84/90) |
| Bond | 97% (29/30) |
| Dates | 97% (58/60) |
| Cut-offs | 97% (174/180) |
| Who can apply | 90% (54/60) |
| Other | 91% (82/90) |
| **All fields** | **94% (481/510)** |

## Other checks

- Eligibility verdict (fixed rules in code) same as with the answer key: 87% (26/30)
- Invented values (notice says nothing, model filled one in): 4 of 306 empty fields
- Extractions that failed after the retry: 1 of 30
- Time per extraction: median 15.2s, slowest 26.1s (calls run back to back, so Groq free-tier rate limits add waiting; a single run in the app is faster)

## Mistakes

| Notice | Field | Expected | Got | Runs wrong |
|---|---|---|---|---|
| 2 | allowed_batches | (empty) | 2026 | 3 of 3 |
| 2 | eligibility verdict | True | False | 3 of 3 |
| 3 | (whole notice) | an extraction | RateLimitError: Error code: 429 - Rate limit reached for model `openai/gpt-oss-2 | 1 of 3 |
| 6 | work_mode | onsite | null | 2 of 3 |
| 7 | work_mode | onsite | null | 3 of 3 |
| 10 | allowed_batches | (empty) | 2027 | 1 of 3 |
| 10 | stipend_per_month | 25000 | null | 3 of 3 |
