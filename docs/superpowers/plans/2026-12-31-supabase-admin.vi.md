# Supabase Postgres and Admin Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuyển toàn bộ dữ liệu sang Supabase Postgres và thêm trang `/admin` có đăng nhập để sửa `SYSTEM_PROMPT` và xem lịch sử chat mà không deploy lại.

**Architecture:** Các kho hiện có (`SessionStore`, `RateLimiter`, `Counter`, `TallyStore`) có thêm bản Postgres thay bản Redis; app không đổi. Ba kho mới (`AdminStore`, `PromptStore`, `HistoryStore`) được truyền vào `createApp(deps)` theo cùng cách. Trang admin là một file HTML thứ ba của Vite.

**Tech Stack:** Thêm `postgres` (chạy thật) và `@electric-sql/pglite` (chỉ để test). Gỡ `@upstash/redis`. Còn lại giữ nguyên.

**Spec:** [2026-12-31-supabase-admin-design.vi.md](../specs/2026-12-31-supabase-admin-design.vi.md)

## Global Constraints

- Node 22, TypeScript `strict`, không `any`. Import tương đối ở backend có đuôi `.js`.
- Kết nối: connection string **Transaction pooler** (cổng 6543), `prepare: false`, `max: 3`, mỗi truy vấn tối đa 3 giây.
- Mọi lỗi database đổi thành `STORAGE_UNAVAILABLE` và **bỏ lỗi gốc** (lỗi gốc có thể chứa text CV hoặc IP).
- Thời gian trong truy vấn lấy từ app (`new Date()` truyền làm tham số), không dùng `now()`, để test chỉnh được đồng hồ. Riêng `pg_cron` dùng `now()`.
- Mọi bảng trong schema `app`, bật RLS.
- TTL: phiên 1.800 giây, lịch sử 30 ngày, số đếm 90 ngày, phiên admin 28.800 giây (không gia hạn).
- Mật khẩu 12–200 ký tự; `scrypt` N=2^15, r=8, p=3, salt 16 byte, khóa 32 byte, `maxmem` 64 MiB. Tên admin khớp `^[a-z0-9_-]{3,32}$` sau `trim` và chuyển chữ thường.
- Prompt 1–8.000 ký tự. Giới hạn `login`: 10 lần mỗi giờ mỗi IP.
- Không log mật khẩu, mã phiên, prompt, CV, câu hỏi, câu trả lời. Không dùng CV của người thật để test.
- `DATABASE_URL` do chủ dự án tự nhập vào Vercel và `.env.admin`; không gửi trong chat.
- Mỗi task là một nhánh và một PR, commit tiếng Anh, thêm một mục vào `AI_USAGE.md`. Merge vào `main` là lên production.
- `frontend/src/components/UploadArea.tsx` đang có ghi chú riêng của chủ dự án: không commit, không xóa.

## Review Focus

1. Database lỗi hoặc bị tạm dừng: người dùng thấy "We couldn't reach our storage", app không crash; đọc prompt lỗi thì dùng bản mặc định; lưu lịch sử lỗi thì người dùng vẫn nhận đủ câu trả lời (Task 2, 4, 5).
2. CV tải lên **trước** khi có thông báo mới: không được vào lịch sử (Task 5).
3. Hai tab hỏi cùng lúc: giữ được cả hai câu (Task 2).
4. Admin lưu prompt bỏ mất phần thẻ `cv_`: trang hỏi lại, và khôi phục mặc định chạy được (Task 4, 6).
5. Phiên admin hết hạn khi đang sửa prompt: đăng nhập lại, chữ đang sửa còn nguyên (Task 6).

---

## Task 0: Việc bạn làm (trước khi merge Task 2)

- [ ] Tạo tài khoản và một project Supabase, vùng **Singapore**.
- [ ] Vào Connect, chép connection string loại **Transaction pooler**.
- [ ] Dán vào biến `DATABASE_URL` trong Vercel (Production và Preview), và vào file `.env.admin` ở thư mục gốc trên máy bạn.

---

### Task 1: Lớp database và schema (chưa đổi hành vi của app)

**Files:**
- Create: `backend/src/db.ts`, `backend/db/001_schema.sql`, `backend/db/002_cron.sql`, `backend/scripts/migrate.ts`, `backend/test/helpers/testDb.ts`
- Modify: `backend/package.json`, `package.json` (script `db:migrate`)
- Test: `backend/test/unit/db.test.ts`

**Interfaces — Produces:**

```ts
export type Db = { query<Row>(text: string, params?: unknown[]): Promise<Row[]> };
export function connectDb(url: string): Db;
export function testDb(): Promise<Db>; // PGlite trong bộ nhớ, đã chạy 001_schema.sql
```

Schema (`001_schema.sql`, chạy lại nhiều lần không lỗi):

```sql
create schema if not exists app;
create table if not exists app.sessions (
  id_hash text primary key, data jsonb not null, version int not null default 1,
  expires_at timestamptz not null);
create table if not exists app.rate_limits (
  key text primary key, count int not null, expires_at timestamptz not null);
create table if not exists app.neurons (day date primary key, used int not null);
create table if not exists app.tallies (
  key text not null, field text not null, count int not null, expires_at timestamptz not null,
  primary key (key, field));
create table if not exists app.conversations (
  id text primary key, reviews jsonb not null, turns jsonb not null, updated_at timestamptz not null);
create index if not exists conversations_newest on app.conversations (updated_at desc);
create table if not exists app.admins (
  username text primary key, password_hash text not null, version int not null default 1);
create table if not exists app.admin_sessions (
  token_hash text primary key, username text not null references app.admins on delete cascade,
  version int not null, expires_at timestamptz not null);
create table if not exists app.prompts (
  id bigint generated always as identity primary key,
  body text, -- null: back to the prompt in the code
  created_by text not null, created_at timestamptz not null);
-- and "enable row level security" for each of the eight tables
```

`002_cron.sql` bật `pg_cron` và đặt job `cleanup` chạy mỗi phút: xóa dòng hết hạn trong `sessions`, `rate_limits`, `tallies`, `admin_sessions`; `conversations` cũ hơn 30 ngày; `neurons` cũ hơn 2 ngày; và `cron.job_run_details` cũ hơn 1 ngày. PGlite không có `pg_cron`, nên test không chạy file này.

- [ ] **Step 1:** Viết `db.test.ts`: schema chạy hai lần không lỗi; cả 8 bảng có `relrowsecurity = true`; không bảng nào nằm trong `public`; lỗi SQL đổi thành `AppError` mã `STORAGE_UNAVAILABLE` và `cause` là `undefined`.
- [ ] **Step 2:** Chạy `npm run test:unit -w backend`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết `db.ts`, hai file SQL, `testDb.ts`, `migrate.ts` (đọc `.env.admin`, chạy các file theo thứ tự).
- [ ] **Step 4:** Chạy lint, typecheck, test. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat: add the Postgres schema and a small database layer`.
- [ ] **Step 6 (sau Task 0):** `npm run db:migrate`, rồi chạy `select jobname, schedule from cron.job` trong SQL editor. Kỳ vọng: một job `cleanup`.

---

### Task 2: Chuyển phiên, giới hạn, quota và số đếm sang Postgres

**Files:**
- Create: `backend/src/session/postgresStore.ts`
- Modify: `backend/src/{index,config,rateLimit,dailyBudget,stats}.ts`, `backend/scripts/stats.ts`, `.env.example`, `vercel.json`, `frontend/src/privacy/text.ts`, `README.md`
- Delete: `backend/src/session/redisStore.ts` và các test chỉ dành cho Redis
- Test: `backend/test/unit/{sessionStore,rateLimit,dailyBudget,stats,config}.test.ts`

**Interfaces:**
- Consumes: `Db`, `connectDb`, `testDb` (Task 1).
- Produces: `PostgresStore implements SessionStore`, `PostgresRateLimiter`, `PostgresCounter`, `PostgresTallyStore`, đều `constructor(db: Db)`; `Config.databaseUrl: string | null` thay `Config.redis`.

Ba chỗ test và chữ ký không quyết định được:

- `get`: một lệnh `update … set expires_at = $2 where id_hash = $1 and expires_at > $3 returning data`.
- `update`: đọc `data` và `version`, áp hàm đổi, ghi với điều kiện `version` chưa đổi; bị người khác ghi trước thì đọc lại, tối đa 3 lần.
- Giới hạn và quota: một lệnh `insert … on conflict do update … returning`, không đọc trước rồi mới ghi.

- [ ] **Step 1:** Đổi các `describe.each` sang hai bản `Memory` và `Postgres` (dùng `testDb()`), giữ nguyên mọi test hiện có. Thêm:

```ts
it("keeps both turns when two requests save at once", async () => {
  const id = await store.create("cv");
  const add = (turnId: string) =>
    store.update(id, (s) => ({ ...s, turns: [...s.turns, turn(turnId)] }));
  await Promise.all([add("a"), add("b")]);
  expect((await store.get(id))!.turns.map((t) => t.id).sort()).toEqual(["a", "b"]);
});
it("never stores the session id itself", async () => {
  const id = await store.create("cv");
  const rows = await db.query("select id_hash from app.sessions");
  expect(JSON.stringify(rows)).not.toContain(id);
});
```

  `config.test.ts`: production thiếu `DATABASE_URL` thì ném `Missing environment variables: DATABASE_URL`; trên máy dev thiếu thì `databaseUrl: null`.
- [ ] **Step 2:** Chạy test. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết bốn lớp, đổi `index.ts`, gỡ `@upstash/redis`.
- [ ] **Step 4:** Đặt region của API là `sin1` trong `vercel.json` (xem tài liệu Vercel hiện hành về cú pháp khi dùng `services`), để app ở gần database.
- [ ] **Step 5:** Trang riêng tư và thông báo: "Upstash" thành "Supabase", cả hai ngôn ngữ. README cập nhật.
- [ ] **Step 6:** Chạy lint, typecheck, test:unit, test:integration, build, test:e2e. Kỳ vọng: PASS.
- [ ] **Step 7:** Commit `feat: keep all data in Supabase Postgres`.
- [ ] **Step 8:** Kiểm tra `DATABASE_URL` đã có trong Vercel, merge, rồi trên production: tải CV bịa, nhận xét, hỏi một câu, Làm lại; `/api/status` trả `200`. Giữ biến Upstash trong Vercel thêm một tuần để còn quay lại được.

---

### Task 3: Tài khoản admin và API đăng nhập

**Files:**
- Create: `backend/src/admin/{password,adminStore,auth}.ts`, `backend/src/routes/admin.ts`, `backend/scripts/createAdmin.ts`
- Modify: `backend/src/{app,index,errors,rateLimit}.ts`, `backend/src/session/cookie.ts`, `backend/test/helpers/testApp.ts`, `backend/test/e2eServer.ts`, `frontend/src/api/types.ts`, `frontend/src/i18n.ts`
- Test: `backend/test/unit/{password,adminStore,adminAuth}.test.ts`, `backend/test/integration/adminAuth.test.ts`

**Interfaces — Produces:**

```ts
export function hashPassword(password: string): Promise<string>; // "<salt>.<hash>" base64url
export function verifyPassword(password: string, stored: string): Promise<boolean>; // timingSafeEqual
export type AdminAccount = { username: string; passwordHash: string; version: number };
export interface AdminStore {
  getAccount(username: string): Promise<AdminAccount | null>;
  saveAccount(account: AdminAccount): Promise<void>;
  createSession(username: string, version: number): Promise<string>; // mã 32 byte; database giữ SHA-256
  getSession(token: string): Promise<{ username: string; version: number } | null>;
  deleteSession(token: string): Promise<void>;
}
export class MemoryAdminStore implements AdminStore {}
export class PostgresAdminStore implements AdminStore {}
export function login(store, username, password): Promise<string | null>;
export function currentAdmin(store, token?: string): Promise<AdminAccount | null>;
export function changePassword(store, account, current, next): Promise<string | null>; // mã phiên mới
export function createAdmin(store, username): Promise<string>; // mật khẩu ngẫu nhiên
export function adminRoutes(deps: AppDeps): Router; // gắn ở /api/admin
```

Phiên chỉ hợp lệ khi `session.version === account.version`; đổi mật khẩu tăng `version`, nên mọi phiên cũ hỏng cùng lúc. Cookie `admin_sid`, `Path=/api/admin`. Lỗi mới: `ADMIN_LOGIN_FAILED` (401, "Wrong username or password."), `ADMIN_LOGIN_REQUIRED` (401, "Please log in again."), `NOT_FOUND` (404). Đường dẫn: `POST /login`, `POST /logout`, `GET /me`, `PUT /password`; mọi response `Cache-Control: no-store`.

- [ ] **Step 1:** Viết test: đúng mật khẩu thì `200` và cookie có `HttpOnly`, `SameSite=Strict`, `Path=/api/admin`; sai tên và sai mật khẩu trả hai body giống hệt; không cookie thì `401`; đăng xuất rồi gửi lại cookie cũ vẫn `401`; lần thử thứ 11 trong giờ là `429` kể cả đúng mật khẩu; đổi mật khẩu thì trình duyệt khác bị `401`; `console.error` không chứa mật khẩu; database không chứa mã phiên gốc.
- [ ] **Step 2:** Chạy test. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết code. Trên máy dev không có database, `index.ts` tạo `admin` trong bộ nhớ và in mật khẩu ra terminal (production bắt buộc có database nên không in trên Vercel).
- [ ] **Step 4:** Chạy lint, typecheck, test. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat: add admin accounts and login`.

---

### Task 4: Prompt sửa được

**Files:**
- Create: `backend/src/ai/promptStore.ts`
- Modify: `backend/src/ai/prompts.ts`, `backend/src/routes/{admin,chat,review}.ts`, `backend/src/{app,index}.ts`, `backend/scripts/{evalInjection,injection}.ts`, test helpers
- Test: `backend/test/unit/{prompts,promptStore}.test.ts`, `backend/test/integration/adminPrompt.test.ts`

**Interfaces — Produces:**

```ts
export function systemPrompt(language?: Language, today?: Date, base?: string): string; // base mặc định SYSTEM_PROMPT
export type PromptVersion = { id: number; body: string | null; createdBy: string; createdAt: string };
export interface PromptStore {
  current(): Promise<string | null>; // null: dùng bản trong code
  save(body: string | null, by: string): Promise<void>;
  versions(): Promise<PromptVersion[]>; // 20 bản mới nhất
}
export class MemoryPromptStore implements PromptStore {}
export class PostgresPromptStore implements PromptStore {}
export function currentPrompt(store: PromptStore): Promise<string>; // lỗi → SYSTEM_PROMPT, log { code: "PROMPT_UNAVAILABLE" }
```

API: `GET /prompt` → `{ prompt, isDefault, defaultPrompt, versions }`; `PUT /prompt { prompt }`; `DELETE /prompt` (lưu `body = null`).

- [ ] **Step 1:** Viết test:

```ts
it("keeps the default prompt that was checked with the real models", () => {
  expect(createHash("sha256").update(SYSTEM_PROMPT).digest("hex")).toBe(
    "b927eda6992012d7d4611d295cca9378e56d4d37b3264f3b5ef421ebb1ef241a",
  );
});
it("keeps the date and the language after a prompt of the admin", () => {
  const text = systemPrompt("vi", new Date("2031-03-05T10:00:00Z"), "Be very brief.");
  expect(text.startsWith("Be very brief.\n\nToday's date is 2031-03-05")).toBe(true);
  expect(text).toContain("Answer in Vietnamese");
});
```

  Thêm: chưa đăng nhập thì cả ba route `401` và không lưu gì; sau `PUT`, nhận xét **và** chat kế tiếp gửi cho AI giả prompt mới; chuỗi toàn khoảng trắng hoặc 8.001 ký tự là `400`; `DELETE` trả lại bản mặc định; `versions` mới nhất trước; kho lỗi thì `POST /api/chat` vẫn `200`.
- [ ] **Step 2:** Chạy test. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết code. `review.ts` và `chat.ts` đọc prompt sau khi đã qua giới hạn lượt gọi. Thêm cờ `--saved` cho `eval:injection` để thử bản đang lưu trong database.
- [ ] **Step 4:** Chạy lint, typecheck, test. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat: let an admin change the system prompt`.

---

### Task 5: Lưu lịch sử và thông báo riêng tư mới (cùng một PR)

**Files:**
- Create: `backend/src/history/historyStore.ts`
- Modify: `backend/src/session/types.ts`, `backend/src/routes/{admin,chat,cv,review}.ts`, `backend/src/{app,index}.ts`, `frontend/src/i18n.ts`, `frontend/src/privacy/text.ts`, `frontend/src/App.test.tsx`, `README.md`

**Interfaces — Produces:**

```ts
export type Conversation = { id: string; updatedAt: string; reviews: Reviews; turns: Turn[] };
export type ConversationSummary = { id: string; updatedAt: string; questionCount: number; firstQuestion: string }; // tối đa 120 ký tự
export interface HistoryStore {
  save(id: string, content: Pick<Conversation, "reviews" | "turns">): Promise<void>;
  list(page: number): Promise<{ items: ConversationSummary[]; hasMore: boolean }>; // 20 mỗi trang
  get(id: string): Promise<Conversation | null>;
  delete(id: string): Promise<void>;
}
export function historyIdOf(sessionId: string): string; // 32 ký tự đầu của sha256 hex
export function recordHistory(deps, sessionId: string, session: Session): void; // qua keepAlive, không bắt người dùng chờ
```

`Session` thêm `keepHistory?: boolean`, đặt `true` lúc tải CV. Phiên cũ không có cờ này nên không bị lưu. API: `GET /conversations?page=0`, `GET /conversations/:id`, `DELETE /conversations/:id`.

- [ ] **Step 1:** Viết test cho kho (hai bản): lưu hai lần cùng mã là một mục và lên đầu; 21 cuộc cho `hasMore: true`; quá 30 ngày thì không còn trong `list` và `get`. Test tích hợp:

```ts
it("keeps the chat but never the CV, the job description or the session id", async () => {
  // upload CV + "JOB-MARKER", review, hỏi "How?", rồi DELETE /api/session
  const { items } = (await admin.get("/api/admin/conversations?page=0")).body;
  expect(items[0]).toMatchObject({ questionCount: 1, firstQuestion: "How?" });
  const shown = (await admin.get(`/api/admin/conversations/${items[0].id}`)).text;
  for (const secret of [LONG_CV.slice(0, 40), "JOB-MARKER", sessionId]) {
    expect(shown).not.toContain(secret);
  }
});
```

  Thêm: phiên không có `keepHistory` thì không lưu; chưa đăng nhập thì `401`; `page=-1` là `400`; `save` ném lỗi thì chat vẫn có `done` và log chỉ có `{ code: "HISTORY_NOT_SAVED" }`; xóa phiên khi AI đang viết thì câu đó không vào lịch sử; câu bị Stop được lưu `stopped: true`.
- [ ] **Step 2:** Chạy test. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết code; gọi `recordHistory` chỉ khi `store.update` trả `true`.
- [ ] **Step 4:** Đổi thông báo và trang riêng tư (cả hai ngôn ngữ, đổi ngày) theo mục 5 của spec. Gửi ảnh cho chủ dự án duyệt chữ trước khi merge.
- [ ] **Step 5:** Chạy cả bộ kiểm tra. Kỳ vọng: PASS.
- [ ] **Step 6:** Commit `feat: keep chats for 30 days for the admin and say so`.

---

### Task 6: Trang /admin

**Files:**
- Create: `frontend/admin/index.html`, `frontend/src/admin/{main,AdminApp,LoginForm,PromptEditor,HistoryList,PasswordForm}.tsx`, `frontend/src/admin/api.ts`
- Modify: `frontend/vite.config.ts`, `frontend/src/api/client.ts` (export `request`), `backend/test/e2eServer.ts`, `README.md`
- Test: `frontend/src/admin/AdminApp.test.tsx`, `e2e/admin.spec.ts`

**Interfaces:**
- Consumes: API của Task 3–5; `ReviewCards`, `ChatTurn`, `ErrorNotice`; `request<T>()`.
- Produces: `login`, `logout`, `fetchMe`, `changePassword`, `fetchPrompt`, `savePrompt`, `resetPrompt`, `fetchConversations(page)`, `fetchConversation(id)`, `deleteConversation(id)`.

- [ ] **Step 1:** Viết `AdminApp.test.tsx`: chưa đăng nhập chỉ thấy form; nút Lưu khóa khi chưa đổi, khi trống, khi quá 8.000; lưu bản không có "cv_" thì hỏi lại; khôi phục mặc định hỏi lại; `PUT` trả `401` thì hiện form, đăng nhập xong chữ chưa lưu còn nguyên; lịch sử trống hiện "Chưa có cuộc chat nào."; xóa hỏi lại rồi mới gửi; hai mật khẩu mới khác nhau thì không gửi.
- [ ] **Step 2:** Chạy test. Kỳ vọng: FAIL.
- [ ] **Step 3:** Viết giao diện, cùng màu và kiểu nút với app hiện tại. `admin/index.html` có `lang="vi"` và `noindex`; thêm vào `build.rollupOptions.input`.
- [ ] **Step 4:** `e2e/admin.spec.ts`: người dùng tải CV và hỏi; admin đăng nhập, thấy câu hỏi, sửa prompt, tải lại vẫn thấy, khôi phục, đăng xuất; axe sạch và không cuộn ngang ở 360 px.
- [ ] **Step 5:** Chạy cả bộ. Kỳ vọng: PASS. Chụp ảnh ba tab gửi chủ dự án duyệt trước khi merge.
- [ ] **Step 6:** Commit `feat: add the admin page`. Sau khi merge: `curl -sL -o /dev/null -w "%{http_code}" https://ai-cv-fb.vercel.app/admin` trả `200`.
- [ ] **Step 7 (chủ dự án làm):** `npm run admin:create -- <tên>`, đăng nhập, đổi mật khẩu. Thử sửa prompt thành một câu dễ nhận ra, hỏi một câu, thấy AI làm theo mà không deploy, rồi khôi phục.
