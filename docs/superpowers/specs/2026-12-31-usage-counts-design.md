# Design: usage counts, error alerts and a "helpful" button

Date: 2026-12-31. Status: the owner chose this scope. The choices below are the assistant's.

## Why

20 to 50 people are going to be invited. The owner has to know how far they get, what goes wrong and
whether the answers help. Vercel keeps logs for one hour only.

## Goals

- Daily totals, with no IP address, no session id and no text from a CV, question or answer.
- An email to the owner when users see server errors, or when the site does not answer.
- A vote under the review and under each answer.
- No new account, no new secret and no cost.

Not now: an admin page, charts, a written comment with a vote, counting different people.

## Approaches

| Part | Chosen | Not chosen |
| --- | --- | --- |
| Where to count | A Redis hash for each day (kept 90 days) | An analytics service: one more company gets data |
| Alerts | A GitHub Actions run each hour asks `/api/status`; a failed run emails the owner | Sentry or a Telegram bot: needs an account or a token |
| Reading the numbers | `npm run stats` with the Redis keys in `.env.admin`, or the Upstash data browser | A web page: needs a login first |

## Parts

- Counted: `upload`, `review` (first of a session), `translation`, `question` (answered in full),
  `first_question`, `error:<CODE>`, `feedback:<review|answer>:<yes|no>`.
- Counting never fails a request and never makes it wait.
- `GET /api/status` answers 503 when there were 3 or more server errors (AI, storage, internal, daily
  limit) in this hour and the one before it. It shows the codes, not the numbers.
- `POST /api/feedback` needs a session, and one address gets 60 an hour.
- The privacy page says what is counted and for how long.

## Limits

- The totals count events, not people.
- A vote can be given again after a reload.
- GitHub can start a scheduled run late, and it stops them after 60 days without a commit.
- A broken AI is only noticed when somebody uses the app.
