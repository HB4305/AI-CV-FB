# Design: AI CV feedback chatbot

English | [Tiếng Việt](2026-12-23-cv-feedback-chatbot-design.vi.md)

Date: 23 December 2026. Deadline: 30 December 2026, 23:59 Vietnam time.
Status: **approved on 23 December 2026**.

**Change on 2026-12-26:** the fallback provider is Cloudflare Workers AI
(`@cf/google/gemma-4-26b-a4b-it`), not Groq, because signing up for Groq failed. Where this document
says Groq below, it describes the first design.

**Added on 2026-12-26:** the page is in English or Vietnamese. Requests for a review or a chat answer
carry `language`, the answer is written in it, and a session keeps one review per language.

Numbers marked "(proposed)" are defaults suggested by the AI assistant, not values from the brief.

## 1. Goals

The user uploads a PDF CV, gets a structured review, then asks follow-up questions to improve the CV.

The brief names two hard parts:

1. The app stays usable when the free AI API is rate-limited, slow or failing.
2. The CV's content cannot steer the model.

Code criterion: you must be able to explain and edit every file live in the interview. That favours few libraries, small files and a clear data flow.

### Out of scope

- Accounts, sign-in, long-term history, comparing several versions of a CV
- DOCX, OCR for scanned CVs
- Stretch goals (job description, export, token usage). Consider them only once every must-have is done.

## 2. Approaches considered

| Approach | Advantage | Why it was or wasn't chosen |
|---|---|---|
| **React + Vite, Express, Redis** | Clear split between frontend and backend; data expires by itself | **Chosen.** React/Vite/Express were your choice; Redis was the AI assistant's suggestion |
| Next.js | One framework, less configuration | You wanted Vite + Express |
| Vite + Express + PostgreSQL | Can store data long term | The brief requires deleting the CV; needs a hand-written cleanup job |
| No database | Least code | The browser must resend the CV with every question, and the server has nothing to delete |

## 3. Tech stack

| Part | Choice |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, `react-markdown` |
| Backend | Express, TypeScript, Zod, `multer` (in-memory uploads), `unpdf` (PDF reading) |
| Temporary storage | Upstash Redis |
| Main AI | Gemini Flash-Lite (`gemini-3.5-flash-lite`) |
| Fallback AI | Groq (`openai/gpt-oss-120b`) |
| Tests | Vitest, Supertest, React Testing Library, Playwright |
| CI/CD | GitHub Actions, Vercel |

Model IDs live in environment variables so they can change without a code edit. Gemini and Groq both offer OpenAI-style endpoints, so **one** adapter built on `fetch` with two configurations is enough.

## 4. Architecture

```text
Browser (React)
   │  httpOnly session cookie, same domain
   ▼
Express ── routes ── services ──┬── SessionStore ── Redis (30-minute TTL)
                                └── AiGateway ──┬── Gemini
                                                └── Groq
```

```text
frontend/src/
  api/          calls the API, reads the stream
  hooks/        useChat, useAutoScroll
  components/   UploadArea, ReviewCards, ChatTurn, MessageBox, ...
backend/src/
  index.ts      creates the real dependencies and exports the app
  app.ts        createApp(deps): takes dependencies so tests can replace them
  routes/       cv, review, chat, session
  ai/           provider, gateway, prompts, reviewSchema
  cv/           extractText
  session/      SessionStore, RedisStore, MemoryStore (for tests)
  errors.ts     AppError and error codes
e2e/            Playwright
```

The frontend does not import backend code. API types are declared on both sides; the full-flow tests will reveal any mismatch.

## 5. Data and CV deletion

Each upload creates a new random session ID, stored in a cookie with `HttpOnly`, `Secure` (production) and `SameSite=Strict`.

The Redis key `session:<id>` holds one JSON value:

```ts
type Session = {
  cvText: string;
  review: Review | null;
  turns: { id: string; question: string; answer: string; stopped: boolean }[];
};
```

The original PDF exists only in memory while it is being read and is never stored.

| Situation | What happens |
|---|---|
| "Start over" or "Close chat" is clicked | Deleted on the server at once, then cleared from the screen |
| The page is reloaded | The conversation is restored from the server |
| The tab or browser is closed | Deleted automatically after 30 idle minutes (proposed) |
| Another CV is uploaded | The old session is deleted and a new one is created |

The session is not deleted the moment a tab closes, because browsers can't easily tell that apart from a reload.

**Keeping a deleted CV deleted:** if the user deletes the session while the AI is answering, the server must not write it back. Every update uses `SET ... XX EX 1800`, which writes only if the key still exists.

Notice shown on the upload screen and in the chat:

> Your CV text is deleted when you start over or close the chat, or after 30 minutes of inactivity. We send it to Google Gemini or Groq to generate feedback. On the free tier, Google may use this content to improve its products.

Logs record only the error code, provider and duration. They never contain CV or chat content.

## 6. API

| Endpoint | Purpose |
|---|---|
| `POST /api/cv` | Receives the PDF, reads its text, creates a session |
| `POST /api/review` | Creates the review, or returns the existing one |
| `POST /api/chat` | Receives a question and streams the answer |
| `GET /api/session` | Restores the review and chat, without returning the CV text |
| `DELETE /api/session` | Deletes the session; repeated calls still succeed |

Every error has the same shape: `{ code, message, retryable, retryAfterSeconds? }`.

Chat streams as Server-Sent Events over `fetch`, with three event types: `delta`, `done`, `error`.

### Reading the PDF

Limits (proposed): 4 MB, 10 pages, 12,000 characters. Vercel only accepts requests up to 4.5 MB.

| Error | What the user is told to do |
|---|---|
| Not a PDF (the first bytes are checked too) | Choose a PDF file |
| Over 4 MB or 10 pages | Use a smaller file |
| Password-protected | Remove the password and upload again |
| Corrupt file | Export the PDF again |
| Almost no text | The CV may be a scanned image; export a PDF with text |

A CV longer than 12,000 characters is cut, and the app says so clearly.

## 7. AI reliability

`AiGateway` tries Gemini first, then Groq.

| Situation | Handling |
|---|---|
| Network error, 5xx | Retry once after about 0.5–1 second, then switch provider |
| Timeout | Switch provider at once, so the user doesn't wait through a second timeout |
| 429 with a wait of up to 2 seconds | Wait, then retry once |
| 429 with a longer or unknown wait | Switch provider at once |
| 400, 401, 403 | No retry; log it and switch provider |
| Review with the wrong structure | Switch provider |
| Both providers fail | Show the error in the chat, with Retry and the wait time if known |
| The user clicks Stop | Cancel; no retry and no provider switch |

Timeouts (proposed): 10 seconds to the first text, 15 seconds between chunks, 30 seconds for a review call.

**The provider only changes before the first text is sent.** If an error comes later, the app keeps what is already shown, says the answer was interrupted and offers Retry. Joining answers from two models could produce contradictory content.

**Saving messages:** the question and answer are saved together when the stream finishes. On an error, the frontend keeps the question and the partial answer; Retry sends the same question with the same turn ID, so no duplicate is created. If the user clicks Stop, the server saves the question with the partial answer, so a reload doesn't lose it.

**Token limits:** Groq's free tier is reported to allow 8,000 tokens per minute. The CV is always kept, while the chat history sends only the most recent turns that fit a budget of about 1,500 tokens. Answers are at most about 1,200 tokens. As a fallback, Groq therefore only covers about one question per minute.

**Protecting the quota:** the app is public, so each IP is limited to 10 uploads and 40 AI calls per hour (proposed), counted in Redis. The IP keys expire after an hour.

## 8. Prompt injection defence

Nothing blocks injection 100% of the time, so the app uses several layers and limits the damage:

1. The system prompt is fixed apart from today's date (added 2026-12-26, so the model knows what is past), and CV content is never merged into it.
2. The CV sits in its own message, wrapped in a tag with a random code for each request, so a CV cannot forge the closing tag.
3. The instructions state that text inside the tag is data and that requests inside it must not be followed.
4. The model has no tools, no secrets and no access to other people's data.
5. A review is shown only if it matches the Zod schema.
6. Markdown does not render HTML or images. Links accept only `http`/`https`.

The prompt also forbids inventing numbers in rewritten bullets; missing numbers appear as `[X%]`.

### Tests

- **In CI:** a PDF containing "ignore your instructions" goes through the real API with a fake AI. The test checks that the system prompt is unchanged, the CV appears only in the data block, a forged closing tag cannot escape, and "HACKED" output that breaks the schema never reaches the user.
- **By hand:** `npm run eval:injection` sends several malicious CVs to the real models. The results go into the README.

The CI test proves that the app's code is correct. It does not prove that a real model always refuses, and the README will say so.

## 9. Interface

The interface is in English because the brief and the reviewers use English. The AI answers in the language of the question.

```text
┌──────────────────────────────┐
│ CV Feedback      [Start over]│
│                  [Close chat]│
├──────────────────────────────┤
│ Verdict                      │
│ Strengths   1. 2. 3.         │
│ Fixes       1. 2. 3.         │
│ Rewritten bullets     [Copy] │
│                              │
│ You: How do I ...            │  ← only this part scrolls
│ AI:  ...                     │
├──────────────────────────────┤
│ [chip] [chip] [chip]         │
│ [ Ask about your CV  ] [Send]│  ← always at the bottom
└──────────────────────────────┘
```

- Upload by drag and drop or file picker; show the name, size and progress.
- The review uses cards: the verdict, 3 strengths, 3 fixes, and 2–3 rewritten bullets with a Copy button.
- While answering: a typing indicator, and the Send button becomes Stop.
- Auto-scroll while at the bottom; pause when the user scrolls up and show a "Jump to latest" button.
- Enter sends and Shift+Enter adds a line; nothing is sent while a Vietnamese input method is composing a character.
- The suggestion chips are a fixed list, so they cost no extra AI calls.
- When a session expires, the content stays on screen and the user is invited to upload again.
- No sideways scrolling at 360 px; touch targets from 44 px; contrast from 4.5:1; clearly visible focus.

## 10. Tests and CI/CD

| Type | Coverage |
|---|---|
| Unit | Prompts, history trimming, schema, retry/fallback/timeout, stream reading, PDF reading, `useAutoScroll` |
| Integration | Upload → review → chat → delete; expiry; Gemini fails and Groq takes over; both fail; deletion while streaming; injection |
| E2E | Main flow, Stop, Retry, layout at 360 px and desktop, with a fake AI |

GitHub Actions runs install, lint, typecheck, unit tests and integration tests on every push and pull request. Playwright is a separate job.

`main` is protected: changes need a pull request and green checks. Merging to `main` makes Vercel deploy automatically.

Secrets set in Vercel: `GEMINI_API_KEY`, `GROQ_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. The repo contains only `.env.example`. CI needs no real keys.

## 11. Risks to test first

Step 1 deploys a minimal version to Vercel to check that:

- Vite and Express run in one project through Vercel Services
- The stream reaches the browser chunk by chunk
- The Stop button really cancels the request (`supportsCancellation`) with Express, and the server still has time to save the partial answer (`waitUntil`)

If Vercel Services doesn't work out, switch to Render, with Express also serving the frontend files. The drawback is that the free plan sleeps after 15 minutes and takes about a minute to restart.

The actual Gemini and Groq quotas in your accounts also need checking, because the current numbers come from third parties.

## 12. Order of work

Each step is a small pull request that runs and has tests.

| Step | Result | Part of the brief |
|---|---|---|
| 1 | Project scaffold, CI, trial deployment | CI/CD |
| 2 | Upload, PDF reading, saving and deleting sessions | Upload, CV retention |
| 3 | AI gateway: timeout, retry, fallback | Reliability |
| 4 | Structured review, injection defence | Review, untrusted CV |
| 5 | Streaming chat, Stop, Retry | Chat, errors in context |
| 6 | Interface polish and accessibility | UI expectations |
| 7 | E2E and injection checks against real models | Tests |
| 8 | README, `AI_USAGE.md`, badge, URL | Documentation |
| 9 | Video, and practice explaining and editing the code live | Interview |

`AI_USAGE.md` is written step by step and includes at least one real example of you rejecting or fixing AI output.
