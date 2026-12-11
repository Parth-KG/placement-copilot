# Extraction eval

10 real placement notices from my college (2 to 9 Dec 2026), 3 run(s) each, model `openai/gpt-oss-20b` on Groq. Run on 2026-12-11.
The notices are private (real college emails), so only the scores are here.
An answer key was drafted with an AI chat, then checked by me against each notice.

## By field group

| Group | Correct |
|---|---|
| Money | 93% (84/90) |
| Bond | 83% (25/30) |
| Dates | 87% (52/60) |
| Cut-offs | 91% (163/180) |
| Who can apply | 78% (47/60) |
| Other | 87% (78/90) |
| **All fields** | **88% (449/510)** |

## Other checks

- Eligibility verdict (fixed rules in code) same as with the answer key: 73% (22/30)
- Invented values (notice says nothing, model filled one in): 19 of 306 empty fields
- Extractions that failed after the retry: 2 of 30
- Time per extraction: median 14.6s, slowest 21.5s

## Mistakes

| Notice | Field | Expected | Got | Runs wrong |
|---|---|---|---|---|
| 1 | registration_deadline | null | 2026-12-11 23:59 | 3 of 3 |
| 2 | allowed_batches | (empty) | 2026 | 3 of 3 |
| 2 | eligibility verdict | True | False | 3 of 3 |
| 2 | min_percent_throughout | null | 60.0 | 3 of 3 |
| 3 | work_mode | null | remote | 3 of 3 |
| 4 | bond_months | 18 | 12 | 3 of 3 |
| 7 | work_mode | onsite | null | 3 of 3 |
| 9 | (whole notice) | an extraction | BadRequestError: Error code: 400 - Generated JSON does not match the expected sc | 2 of 3 |
| 9 | min_percent_throughout | null | 50.0 | 1 of 3 |
| 9 | min_ug_percent | 50 | null | 1 of 3 |
| 9 | test_dates | 2026-12-10, 2026-12-15 | (empty) | 1 of 3 |
| 10 | allowed_batches | (empty) | 2027 | 3 of 3 |
| 10 | allowed_branches | (empty) | B.Tech, BCA | 3 of 3 |
| 10 | eligibility verdict | True | False | 3 of 3 |
