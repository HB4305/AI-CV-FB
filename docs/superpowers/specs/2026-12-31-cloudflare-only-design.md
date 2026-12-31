# Design: Cloudflare only

Date: 2026-12-31. Status: approved by the owner in chat.

## Why

The app is going to be offered to real users, and it has no budget yet. Gemini's free plan says not
to send personal information, lets people at Google read the content and uses it to improve
products. A CV is personal information. Cloudflare Workers AI is free up to 10,000 neurons a day and
Cloudflare says that it neither stores the content nor trains on it.

## Goals

- No CV can reach Gemini, whatever keys are set on the server.
- The page can promise that a CV is not used to train AI.
- No cost. The free neurons are counted as they are really used.

Not now: accounts, payments, the admin page, limits for people who share one address.

## Approaches

| Approach | Verdict |
| --- | --- |
| Pay for Gemini | About $35 for 1,000 users by estimate. No budget |
| Remove names and addresses from the CV, keep free Gemini | A CV without a name is still personal, and removal is never complete |
| **Cloudflare only (chosen)** | Free. Fewer answers a day, slower, and one company for both models |

## Models

Each model reviewed invented CVs and answered questions, with the page mostly in Vietnamese
(2026-12-31).

| Model | Result |
| --- | --- |
| `gemma-4-26b-a4b-it` | **First.** As good as Gemini. A review took 8 to 33 s |
| `llama-4-scout-17b-16e-instruct` | **Fallback.** Plainer, but true to the CV. A review took 15 to 16 s |
| `gpt-oss-20b` | Invented results ("12% fewer errors") |
| `mistral-small-3.1-24b-instruct` | Broken Vietnamese, turned 900 ms into 9 ms |
| `glm-4.7-flash` | Invented a skill, wrote its thinking into the answer |
| `gemma-sea-lion-v4-27b-it` | Refuses our requests: it needs strictly alternating roles |
| `qwen3-30b-a3b-fp8`, `glm-5.3-flash` | No longer offered (410) |

## Parts

1. **Providers.** `gemma`, then `llama`, on the same account. Their ids and prices are constants in
   `ai/providers.ts`. `GEMINI_*` and `CLOUDFLARE_MODEL` are no longer read.
2. **Daily budget** (`dailyBudget.ts`), shared by both models, in Redis under the UTC date. Before a
   request the most it can cost is reserved. After it, the reservation is replaced by the number of
   neurons that Cloudflare reports. An answer that stopped halfway has no number, so its reservation
   stays. A request that brought no text gives its reservation back.
3. **Time limits.** First word 10 s → 20 s, whole review 30 s → 60 s, function 120 s → 240 s.
4. **Words.** New privacy notice, no more "demo" in the errors, and the page says that a review can
   take up to a minute.

## Limits

- If Cloudflare is down, or the neurons of the day are used up, there is no other provider.
- Runs from a developer's machine use the same neurons and are not counted.
