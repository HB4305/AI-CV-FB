import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { pdf } from "../test/fakeServer";
import { UploadArea } from "./UploadArea";

const input = () => screen.getByLabelText<HTMLInputElement>(/choose a pdf/i);

describe("choosing a file", () => {
  test("passes on the chosen file", () => {
    const onFile = vi.fn();
    const file = pdf();
    render(<UploadArea onFile={onFile} />);

    fireEvent.change(input(), { target: { files: [file] } });

    expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
    expect(input()).toHaveAttribute("accept", "application/pdf");
  });

  test("passes on a dropped file", () => {
    const onFile = vi.fn();
    const file = pdf();
    render(<UploadArea onFile={onFile} />);

    // Without cancelling "dragover", a browser never sends "drop".
    const allowed = fireEvent.dragOver(input());
    const opened = fireEvent.drop(input(), { dataTransfer: { files: [file] } });

    expect(allowed).toBe(false);
    expect(opened).toBe(false); // the browser must not open the PDF itself
    expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
  });

  test("ignores a drop without a file, such as dragged text", () => {
    const onFile = vi.fn();
    render(<UploadArea onFile={onFile} />);

    fireEvent.drop(input(), { dataTransfer: { files: [] } });

    expect(onFile).not.toHaveBeenCalled();
  });

  test("forgets the choice, so the same file can be chosen again after an error", () => {
    const setValue = vi.spyOn(HTMLInputElement.prototype, "value", "set");
    render(<UploadArea onFile={() => {}} />);

    fireEvent.change(input(), { target: { files: [pdf()] } });

    expect(setValue).toHaveBeenCalledWith("");
    setValue.mockRestore();
  });
});

describe("drag highlighting", () => {
  test("shows a highlight while a file is dragged over", () => {
    render(<UploadArea onFile={() => {}} />);
    const label = screen.getByText(/choose a pdf/i).closest("label")!;

    fireEvent.dragEnter(label);

    expect(label).toHaveClass("bg-blue-50");
  });

  test("removes the highlight when the drag leaves the area", () => {
    render(<UploadArea onFile={() => {}} />);
    const label = screen.getByText(/choose a pdf/i).closest("label")!;

    fireEvent.dragEnter(label);
    fireEvent.dragLeave(label);

    expect(label).not.toHaveClass("bg-blue-50");
  });

  test("no highlight flicker when dragging over a child element", () => {
    render(<UploadArea onFile={() => {}} />);
    const label = screen.getByText(/choose a pdf/i).closest("label")!;
    const child = screen.getByText(/choose a pdf/i); // a span inside the label

    // A browser enters the new element before it leaves the old one. Both events reach the label.
    fireEvent.dragEnter(label);
    fireEvent.dragEnter(child);
    fireEvent.dragLeave(label);
    expect(label).toHaveClass("bg-blue-50");

    fireEvent.dragLeave(child);
    expect(label).not.toHaveClass("bg-blue-50");
  });

  test("removes the highlight and passes the file on drop", () => {
    const file = pdf();
    const onFile = vi.fn();
    render(<UploadArea onFile={onFile} />);
    const label = screen.getByText(/choose a pdf/i).closest("label")!;

    fireEvent.dragEnter(label);
    fireEvent.drop(label, { dataTransfer: { files: [file] } });

    expect(label).not.toHaveClass("bg-blue-50");
    expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
  });
});

test("a file dropped beside the area does not make the browser leave the page", () => {
  const onFile = vi.fn();
  render(<UploadArea onFile={onFile} />);

  // false: the browser's own action, opening the file, was cancelled.
  expect(fireEvent.dragOver(document.body)).toBe(false);
  expect(fireEvent.drop(document.body)).toBe(false);
  expect(onFile).not.toHaveBeenCalled();
});

describe("while reading a file", () => {
  const reading = (name: string, size: number, percent: number) =>
    render(<UploadArea onFile={() => {}} reading={{ file: { name, size }, percent }} />);

  test("shows the name, the size and the upload progress", () => {
    reading("cv.pdf", 1.2 * 1024 * 1024, 45);

    expect(screen.getByText("cv.pdf · 1.2 MB")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Uploading 45%");
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "45");
    expect(screen.queryByLabelText(/choose a pdf/i)).not.toBeInTheDocument();
  });

  test("shows a small size in KB", () => {
    reading("cv.pdf", 200 * 1024, 10);

    expect(screen.getByText("cv.pdf · 200 KB")).toBeInTheDocument();
  });

  test("says it is reading once everything is sent", () => {
    reading("cv.pdf", 1_000, 100);

    expect(screen.getByRole("status")).toHaveTextContent("Reading your CV…");
  });
});
