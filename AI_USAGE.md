# AI usage

This file records how AI tools were used in each task, and what was rejected or changed.

## Task 1: Project scaffold and CI

**Tool:** Claude Code (Claude Opus 5.6)

**What the AI did**

- Proposed the configuration files. I created most of them by hand from its instructions; it created the Vite and Vitest configs.
- Wrote the health endpoint, the React app shell, their tests, and the CI workflow.
- Ran lint, type checks, tests and the build, and opened the app in a browser.
- Explained each file so that I can maintain it myself.

**What I changed or rejected**

- The AI wrote several backend files in one go. I asked it to work in small steps so that I could review each file.
- The AI set up the frontend by hand. I asked it to run `npm create vite@latest` and compare. We kept the favicon and the `preview` script, and dropped the demo files, the separate lint setup and the extra TypeScript configs.

**Problems found by checks**

- The first ESLint setup, tried in a temporary folder, reported the unused `_deps` parameter as an error. The rule now allows unused parameters that start with `_`.
- The Vite template uses TypeScript 7, which `typescript-eslint` does not support yet. The project stays on TypeScript 6.0.

## Task 2: Test deployment on Vercel

**Tool:** Claude Code (Claude Opus 5.6)

**What the AI did**

- Compared the planned `vercel.json` with the current Vercel documentation and validated it against Vercel's JSON schema.
- Wrote a temporary streaming route to test streaming and client disconnects, tested it locally, and removed it at the end of the task.
- Found why `/api/health` returned 500 on Vercel, and fixed it.
- Explained CORS, rewrites and the streaming code to me.

**What I did**

- Imported the repository into Vercel and merged the pull requests.
- Ran the checks on the preview deployment myself, because the preview requires my Vercel login.

**What was changed from the plan**

- `vercel.json` was merged first in a separate pull request, because Vercel did not allow the import without it. The AI had expected the first import to work without the file.
- The `api` service has an extra `buildCommand`. The planned config was valid, but it did not work.

**Problems found by checks**

- Vercel started the API from `dist/app.js`, which only exports `createApp`, instead of `src/index.ts`. The AI reproduced this by running Vercel's build locally and comparing several fixes. Running only the type check as the build command makes Vercel use `src/index.ts`.

## Task 3: Reading text from PDFs

**Tool:** Claude Code (Claude Opus 5.6)

**What the AI did**

- Compared the plan with the current documentation of `unpdf` and `@cantoo/pdf-lib`, and tried both libraries in a temporary folder.
- Wrote a test helper that builds small PDFs in memory, so no real CV is used in the tests.
- Wrote the tests first and showed them failing, then wrote `errors.ts` and `extractText.ts`.
- Compared the 16 error codes, statuses and messages with the table in the plan using a script.

**What I did**

- Set the working rules: one file at a time, and no commit or push without asking me.
- Asked for explanations of the tests that I did not understand before continuing.

**What was changed from the plan**

- Four tests were added: exactly 10 pages, extra bytes before the PDF header, the caller's bytes staying unchanged, and whitespace cleanup.
- The code closes each PDF after reading it, and turns off the library's own log warnings. The plan did not mention either.

**Problems found by checks**

- `unpdf` empties the byte array it receives. The code now gives it a copy, and a test covers this.
- The AI first planned to copy with `file.slice()`, but on a Node.js `Buffer` that does not make a copy. It used `new Uint8Array(file)` instead.

## Task 4: Sessions, IP limit, upload and delete

**Tool:** Claude Code (Claude Opus 5.6 for the code, Claude Sonnet 5.6 for this entry)

**What the AI did**

- Compared the plan with the current documentation of `multer`, `@upstash/redis` and Vercel's client IP headers.
- Wrote the tests first and showed them failing, then wrote the session stores, the IP rate limiter, the config loader, the cookie helpers, the upload, view and delete routes, and the error handler.
- Broke the code on purpose to check that the tests catch it.
- Ran lint, type checks, unit tests, integration tests and the build, and uploaded an invented PDF to a local server.
- Explained the files and answered my questions about them.
- On the preview deployment, uploaded, viewed and deleted an invented CV through my browser, with a script because there is no upload screen yet.

**What I did**

- Agreed that only the two Upstash variables are required for now.
- Created the Upstash database, added the two variables in Vercel and redeployed the preview.
- Removed `xx: true` from the Redis store myself, saw two tests fail, and put it back.
- Said that the line-by-line explanations were too long. The AI now explains each file with three questions.

**What was changed from the plan**

- `DELETE /api/session` returns 503 when storage fails, instead of always 204, and keeps the cookie so that the user can try again.
- `GET /api/session` sends `Cache-Control: no-store`.
- The rate limiter runs `INCR`, `EXPIRE NX` and `TTL` in one transaction, so the one-hour window does not move.
- The Upstash client makes one retry with a 3-second timeout, instead of its default five retries with no timeout.
- `multer` reads file names as UTF-8. Its default broke Vietnamese names.
- A deployment on Vercel counts as production even if `NODE_ENV` is not set.

**Problems found by checks**

- An error from the Upstash client contains the whole command, which includes the CV text or the IP address. The original error is now dropped.
- The first `RedisClient` type did not accept the real Upstash client.

**Not verified yet**

- `SET ... XX` against the real Upstash, because no route updates a session yet.
- That `req.ip` on Vercel is the visitor's address.
