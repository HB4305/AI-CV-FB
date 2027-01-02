import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DRAFT } from "../test/draft";
import { CvEditor } from "./CvEditor";
import type { Edits } from "./edits";

const { makePdf, saveFile } = vi.hoisted(() => ({ makePdf: vi.fn(), saveFile: vi.fn() }));
vi.mock("./CvPdf", () => ({ makePdf }));
vi.mock("../utils/saveFile", () => ({ saveFile }));

beforeEach(() => void makePdf.mockResolvedValue(new Blob(["pdf"])));
afterEach(() => vi.resetAllMocks());

function Editor() {
  const [edits, setEdits] = useState<Edits>({});
  return (
    <CvEditor
      draft={DRAFT}
      fixes={[{ title: "Add numbers", detail: "Say how many users." }]}
      edits={edits}
      onEdit={(path, text) => setEdits((now) => ({ ...now, [path]: text }))}
      onBack={() => {}}
    />
  );
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const type = (value: string) => fireEvent.change(box(), { target: { value } });

test("lists what the review asked to fix", () => {
  render(<Editor />);
  fireEvent.click(screen.getByText("What the review asked to fix"));
  expect(screen.getByText("Add numbers")).toBeVisible();
});

test("goes from one missing number to the next, then exports what the page says", async () => {
  render(<Editor />);
  expect(screen.getByRole("status")).toHaveTextContent("2 lines need a number");

  press("Fill in");
  expect(box().value.slice(box().selectionStart, box().selectionEnd)).toBe("[X]");
  type("Built a shop for 20 users.");
  press("Fill in");
  expect(box()).toHaveValue("Made it [X%] faster.");
  type("Made it 30% faster.");

  press("Export PDF");
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
  expect(saveFile.mock.calls[0]![1]).toBe("CV - ALEX EXAMPLE.pdf");
  const bullets = makePdf.mock.calls[0]![0].sections[1].entries[0].bullets;
  expect(bullets).toEqual([{ text: "Built a shop for 20 users." }, { text: "Made it 30% faster." }]);
});

test("says so when the PDF cannot be made, and can try again", async () => {
  makePdf.mockRejectedValueOnce(new Error("offline"));
  render(<Editor />);
  for (const text of ["a", "b"]) {
    press("Fill in");
    type(text);
  }
  press("Export PDF");
  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't make the PDF/);
  press("Export PDF");
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a deleted line can be written again", () => {
  render(<Editor />);
  press(/^Edit:\s*Shop$/);
  press("Delete line");
  press(/Deleted line/);
  press("Undo my change");
  expect(box()).toHaveValue("Shop");
});

test("Enter that picks a Vietnamese word does not close the line", () => {
  render(<Editor />);
  press(/^Edit:\s*Shop$/);
  fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
  expect(box()).toBeInTheDocument();
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

test("lists the lines that may be missing", () => {
  render(<Editor />);
  const preview = screen.getByRole("region", { name: "CV preview" });
  expect(within(preview).getByText("Won a prize in 2024")).toBeInTheDocument();
});
