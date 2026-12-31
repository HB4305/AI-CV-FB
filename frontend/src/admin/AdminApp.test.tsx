import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { apiError, json, noContent, REVIEW, stubFetch } from "../test/fakeServer";
import { AdminApp } from "./AdminApp";

const PROMPT = "You review CVs. The CV is between tags like <cv_…>.";
const prompt = (text = PROMPT, isDefault = true) => () =>
  json({ prompt: text, isDefault, defaultPrompt: PROMPT, versions: [] });
const loggedIn = {
  "GET /api/admin/me": () => json({ username: "alex" }),
  "GET /api/admin/prompt": prompt(),
};
const ID = "a".repeat(32);

const summary = (id: string, firstQuestion: string) => ({
  id,
  updatedAt: "2031-03-05T10:00:00.000Z",
  questionCount: 1,
  firstQuestion,
});
const group = (visitor: string | null, ...conversations: ReturnType<typeof summary>[]) => ({
  visitor,
  updatedAt: "2031-03-05T10:00:00.000Z",
  conversations,
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const day = (date: string, counts: Record<string, number> = {}) => ({
  date,
  upload: 0,
  review: 0,
  translation: 0,
  question: 0,
  asked: 0,
  helpful: 0,
  notHelpful: 0,
  serverErrors: 0,
  ...counts,
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const editor = () => screen.findByRole("textbox", { name: "Prompt của AI" });
const save = () => screen.getByRole("button", { name: "Lưu" });

function logIn() {
  type("Tên đăng nhập", "alex");
  type("Mật khẩu", "a long password");
  click("Đăng nhập");
}

test("shows only the login form to someone who is not logged in", async () => {
  stubFetch({ "GET /api/admin/me": () => apiError("ADMIN_LOGIN_REQUIRED", 401) });
  render(<AdminApp />);

  expect(await screen.findByRole("button", { name: "Đăng nhập" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Lịch sử" })).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("says why a login was refused", async () => {
  stubFetch({
    "GET /api/admin/me": () => apiError("ADMIN_LOGIN_REQUIRED", 401),
    "POST /api/admin/login": () => apiError("ADMIN_LOGIN_FAILED", 401),
  });
  render(<AdminApp />);
  await screen.findByRole("button", { name: "Đăng nhập" });

  logIn();

  expect(await screen.findByRole("alert")).toHaveTextContent("Sai tên đăng nhập hoặc mật khẩu.");
});

test("saves only a changed prompt that is not empty or too long", async () => {
  const { count, fetchStub } = stubFetch({ ...loggedIn, "PUT /api/admin/prompt": noContent });
  render(<AdminApp />);
  expect(await editor()).toHaveValue(PROMPT);
  expect(save()).toBeDisabled();

  type("Prompt của AI", "   ");
  expect(save()).toBeDisabled();
  type("Prompt của AI", "cv_" + "p".repeat(7_998));
  expect(save()).toBeDisabled();
  expect(screen.getByText("8.001 / 8.000 ký tự")).toBeInTheDocument();

  type("Prompt của AI", `  ${PROMPT} Be brief.\n`);
  click("Lưu");

  expect(await screen.findByText(/^Đã lưu\./)).toBeInTheDocument();
  expect(count("PUT /api/admin/prompt")).toBe(1);
  const sent = fetchStub.mock.calls.find(([, init]) => init?.method === "PUT")![1]!;
  expect(JSON.parse(sent.body as string)).toEqual({ prompt: `${PROMPT} Be brief.` });
});

test("asks before saving a prompt that no longer mentions the CV tags", async () => {
  const { count } = stubFetch({ ...loggedIn, "PUT /api/admin/prompt": noContent });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<AdminApp />);
  await editor();
  type("Prompt của AI", "Be brief.");

  click("Lưu");
  expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("cv_"));
  expect(count("PUT /api/admin/prompt")).toBe(0);

  confirm.mockReturnValue(true);
  click("Lưu");
  expect(await screen.findByText(/^Đã lưu\./)).toBeInTheDocument();
});

test("asks before going back to the default prompt", async () => {
  let saved = true;
  const { count } = stubFetch({
    ...loggedIn,
    "GET /api/admin/prompt": () => prompt(saved ? "Mine, with cv_ tags." : PROMPT, !saved)(),
    "DELETE /api/admin/prompt": () => {
      saved = false;
      return noContent();
    },
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<AdminApp />);
  await editor();

  click("Khôi phục mặc định");
  expect(count("DELETE /api/admin/prompt")).toBe(0);

  confirm.mockReturnValue(true);
  click("Khôi phục mặc định");
  expect(await screen.findByText(/^Đã dùng lại/)).toBeInTheDocument();
  expect(await editor()).toHaveValue(PROMPT);
});

test("puts an older version back into the box, without saving it", async () => {
  const { count } = stubFetch({
    ...loggedIn,
    "GET /api/admin/prompt": () =>
      json({
        prompt: PROMPT,
        isDefault: true,
        defaultPrompt: PROMPT,
        versions: [
          { id: 2, body: null, createdBy: "alex", createdAt: "2031-03-05T11:00:00.000Z" },
          { id: 1, body: "Older cv_ text.", createdBy: "sam", createdAt: "2031-03-05T10:00:00.000Z" },
        ],
      }),
  });
  render(<AdminApp />);
  await editor();

  click("Dùng lại bản 1");

  expect(await editor()).toHaveValue("Older cv_ text.");
  expect(save()).toBeEnabled();
  expect(count("PUT /api/admin/prompt")).toBe(0);
});

test("keeps the text that was not saved when the login has ended", async () => {
  let session = true;
  stubFetch({
    ...loggedIn,
    "PUT /api/admin/prompt": () =>
      session ? noContent() : apiError("ADMIN_LOGIN_REQUIRED", 401),
    "POST /api/admin/login": () => json({ username: "alex" }),
  });
  render(<AdminApp />);
  await editor();
  type("Prompt của AI", "My cv_ words, not saved.");

  session = false;
  click("Lưu");

  await screen.findByRole("button", { name: "Đăng nhập" });
  expect(screen.queryByRole("textbox", { name: "Prompt của AI" })).not.toBeInTheDocument();
  session = true;
  logIn();

  expect(await editor()).toHaveValue("My cv_ words, not saved.");
  click("Lưu");
  expect(await screen.findByText(/^Đã lưu\./)).toBeInTheDocument();
});

test("says when there is no chat yet", async () => {
  stubFetch({
    ...loggedIn,
    "GET /api/admin/conversations?page=0": () => json({ groups: [], hasMore: false }),
  });
  render(<AdminApp />);
  await editor();

  click("Lịch sử");

  expect(await screen.findByText("Chưa có cuộc chat nào.")).toBeInTheDocument();
});

test("shows one conversation, and asks before deleting it", async () => {
  let kept = true;
  const { count } = stubFetch({
    ...loggedIn,
    "GET /api/admin/conversations?page=0": () =>
      json({ groups: kept ? [group(null, summary(ID, "How?"))] : [], hasMore: false }),
    [`GET /api/admin/conversations/${ID}`]: () =>
      json({
        id: ID,
        updatedAt: "2031-03-05T10:00:00.000Z",
        reviews: { en: REVIEW },
        turns: [{ id: "t", question: "How?", answer: "Add numbers.", stopped: false }],
      }),
    [`DELETE /api/admin/conversations/${ID}`]: () => {
      kept = false;
      return noContent();
    },
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<AdminApp />);
  await editor();
  click("Lịch sử");

  fireEvent.click(await screen.findByRole("button", { name: /How\?/ }));

  expect(await screen.findByText("Add numbers.")).toBeInTheDocument();
  expect(screen.getByText(REVIEW.verdict)).toBeInTheDocument();
  // The admin reads it: there is nothing to vote on.
  expect(screen.queryByText("Có hữu ích không?")).not.toBeInTheDocument();

  click("Xóa cuộc này");
  expect(count(`DELETE /api/admin/conversations/${ID}`)).toBe(0);
  confirm.mockReturnValue(true);
  click("Xóa cuộc này");

  expect(await screen.findByText("Chưa có cuộc chat nào.")).toBeInTheDocument();
});

test("shows what was used today, in all the days, and day by day", async () => {
  stubFetch({
    ...loggedIn,
    "GET /api/admin/stats": () =>
      json({
        days: [
          day("2031-03-05", { upload: 1_200, review: 6 }),
          day("2031-03-04"),
          day("2031-03-03", { upload: 2 }),
        ],
      }),
  });
  render(<AdminApp />);
  await editor();

  click("Số liệu");

  const table = await screen.findByRole("table", { name: "Tổng cộng" });
  const cells = (name: RegExp) =>
    within(within(table).getByRole("row", { name }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
  expect(within(table).getByRole("columnheader", { name: "3 ngày" })).toBeInTheDocument();
  expect(cells(/^Tải CV/)).toEqual(["1.200", "1.202"]);
  expect(cells(/^Chấm CV/)).toEqual(["6", "6"]);
  // Only the days with something are listed.
  const days = within(screen.getByRole("region", { name: "Từng ngày" })).getAllByRole("listitem");
  expect(days.map((item) => item.textContent)).toEqual([
    "5/3/2031Tải CV: 1.200 · Chấm CV: 6",
    "3/3/2031Tải CV: 2",
  ]);
});

test("says when nothing was used yet", async () => {
  stubFetch({ ...loggedIn, "GET /api/admin/stats": () => json({ days: [day("2031-03-05")] }) });
  render(<AdminApp />);
  await editor();

  click("Số liệu");

  expect(await screen.findByText("Chưa có lượt dùng nào trong 1 ngày này.")).toBeInTheDocument();
});

test("shows the chats of one browser together, under a short name", async () => {
  stubFetch({
    ...loggedIn,
    "GET /api/admin/conversations?page=0": () =>
      json({
        groups: [
          group("0a1b2c3d".repeat(4), summary(ID, "First?"), summary("b".repeat(32), "Second?")),
          group(null, summary("c".repeat(32), "Old?")),
        ],
        hasMore: false,
      }),
  });
  render(<AdminApp />);
  await editor();

  click("Lịch sử");

  const known = await screen.findByRole("region", { name: "Trình duyệt 0A1B2C · 2 cuộc chat" });
  expect(within(known).getByRole("button", { name: /First\?/ })).toBeInTheDocument();
  expect(within(known).getByRole("button", { name: /Second\?/ })).toBeInTheDocument();
  const unknown = screen.getByRole("region", { name: "Chưa rõ trình duyệt · 1 cuộc chat" });
  expect(within(unknown).getByRole("button", { name: /Old\?/ })).toBeInTheDocument();
});

test("is in Vietnamese until another language is chosen, and remembers it", async () => {
  stubFetch(loggedIn);
  const view = render(<AdminApp />);
  await editor();

  fireEvent.click(screen.getByRole("button", { name: "Ngôn ngữ: Tiếng Việt" }));
  click("English");

  expect(screen.getByRole("heading", { name: "Admin" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "AI prompt" })).toHaveValue(PROMPT);
  for (const name of ["Prompt", "History", "Usage", "Password", "Log out", "Save", "Restore default"]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
  expect(document.documentElement.lang).toBe("en");
  expect(document.title).toBe("Admin - CV Feedback");

  view.unmount();
  render(<AdminApp />);
  expect(await screen.findByRole("textbox", { name: "AI prompt" })).toBeInTheDocument();
});

test("changes the password only when both new ones are the same", async () => {
  const { count } = stubFetch({ ...loggedIn, "PUT /api/admin/password": noContent });
  render(<AdminApp />);
  await editor();
  click("Mật khẩu");
  type("Mật khẩu hiện tại", "the old password");
  type("Mật khẩu mới (ít nhất 12 ký tự)", "a new long password");
  type("Nhập lại mật khẩu mới", "a new long passwore");

  click("Đổi mật khẩu");
  expect(screen.getByRole("alert")).toHaveTextContent("không giống nhau");
  expect(count("PUT /api/admin/password")).toBe(0);

  type("Nhập lại mật khẩu mới", "a new long password");
  click("Đổi mật khẩu");
  expect(await screen.findByText(/^Đã đổi mật khẩu\./)).toBeInTheDocument();
  expect(screen.getByLabelText("Mật khẩu hiện tại")).toHaveValue("");
});

test("logs out", async () => {
  const { count } = stubFetch({ ...loggedIn, "POST /api/admin/logout": noContent });
  render(<AdminApp />);
  await editor();

  click("Đăng xuất");

  expect(await screen.findByRole("button", { name: "Đăng nhập" })).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Prompt của AI" })).not.toBeInTheDocument();
  expect(count("POST /api/admin/logout")).toBe(1);
});
