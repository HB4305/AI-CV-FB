import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Markdown } from "./Markdown";

test("renders lists and bold text", () => {
  render(<Markdown text={"Try **this**:\n\n- one\n- two"} />);

  expect(screen.getByText("this").tagName).toBe("STRONG");
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["one", "two"]);
});

test("does not turn HTML into elements", () => {
  const { container } = render(
    <Markdown text={'<script>alert(1)</script>\n\n<b onclick="alert(1)">hi</b>'} />,
  );

  expect(container.querySelector("script, b, [onclick]")).toBeNull();
});

test("does not load images", () => {
  const { container } = render(<Markdown text="![me](https://example.com/track.png)" />);

  expect(container.querySelector("img")).toBeNull();
});

test.each(["javascript:alert(1)", "data:text/html,hi", "/api/session", "mailto:a@example.com"])(
  "does not link to %s",
  (url) => {
    render(<Markdown text={`[click](${url})`} />);

    expect(screen.getByText("click")).not.toHaveAttribute("href");
  },
);

test.each(["https://example.com/jobs", "http://example.com/jobs"])(
  "opens %s in a new tab that cannot reach this one",
  (url) => {
    render(<Markdown text={`[jobs](${url})`} />);

    const link = screen.getByRole("link", { name: "jobs" });
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  },
);
