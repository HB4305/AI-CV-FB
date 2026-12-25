import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useAutoScroll } from "./useAutoScroll";

afterEach(() => vi.restoreAllMocks());

function Box({ content }: { content: string }) {
  const { containerRef, atBottom, jumpToLatest } = useAutoScroll(content);
  return (
    <>
      <div data-testid="box" ref={containerRef}>
        {content}
      </div>
      <p>{atBottom ? "at bottom" : "scrolled up"}</p>
      <button type="button" onClick={jumpToLatest}>
        Jump
      </button>
    </>
  );
}

// jsdom has no layout, so the test gives the box its sizes. Like a real box, it cannot be
// scrolled past its end.
function setup() {
  const view = render(<Box content="one" />);
  const box = screen.getByTestId("box");
  const size = { content: 1000, view: 400 };
  let top = 0;
  const clamp = (value: number) => Math.min(value, size.content - size.view);
  Object.defineProperties(box, {
    scrollHeight: { get: () => size.content },
    clientHeight: { get: () => size.view },
    scrollTop: {
      get: () => clamp(top),
      set: (value: number) => {
        top = clamp(value);
      },
    },
  });
  let updates = 0;
  return {
    box,
    size,
    // The user scrolls until this many pixels are still below the view.
    scrollTo(below: number) {
      box.scrollTop = size.content - size.view - below;
      fireEvent.scroll(box);
    },
    // New text arrives.
    change(height = 200) {
      size.content += height;
      top = clamp(top); // a real box forgets a position past its new end
      updates += 1;
      view.rerender(<Box content={`update ${updates}`} />);
    },
  };
}

test("does not move when it is first shown", () => {
  const scrolled = vi.spyOn(Element.prototype, "scrollTop", "set");

  setup();

  expect(scrolled).not.toHaveBeenCalled();
  expect(screen.getByText("at bottom")).toBeInTheDocument();
});

test("follows new content while the view is within 48 px of the end", () => {
  const { box, scrollTo, change } = setup();
  scrollTo(48);

  change();

  expect(box.scrollTop).toBe(800);
  expect(screen.getByText("at bottom")).toBeInTheDocument();
});

test("stops following when the user scrolls up", () => {
  const { box, scrollTo, change } = setup();
  scrollTo(49);
  expect(screen.getByText("scrolled up")).toBeInTheDocument();

  change();

  expect(box.scrollTop).toBe(551);
});

// The browser reports a scroll only with its next frame, and text can arrive before that.
test("does not pull the view back when text arrives before the scroll event", () => {
  const { box, change } = setup();
  change();
  box.scrollTop = 500;

  change();

  expect(box.scrollTop).toBe(500);
});

// Less than 48 px up is still "at the end", however much text comes next.
test("keeps following after a very small scroll that is not reported yet", () => {
  const { box, change } = setup();
  change();
  box.scrollTop = 790;

  change();

  expect(box.scrollTop).toBe(1000);
});

test("notices an early scroll up after the user came to the end by hand", () => {
  const { box, scrollTo, change } = setup();
  scrollTo(0);
  box.scrollTop = 300;

  change();

  expect(box.scrollTop).toBe(300);
});

test("keeps following when the box gets smaller, as when the question box grows", () => {
  const { box, size, change } = setup();
  change();
  size.view = 300;

  change();

  expect(box.scrollTop).toBe(1100);
});

test.each([
  ["the box gets bigger", 200, 500],
  ["the content gets shorter, as when an answer is retried", -600, 400],
])("keeps following when %s", (_name, height, view) => {
  const { box, size, change } = setup();
  change(); // the box is at 800
  size.view = view;

  change(height);
  change();

  expect(box.scrollTop).toBe(size.content - size.view);
});

test("jumps to the latest content and follows again", () => {
  const { box, scrollTo, change } = setup();
  scrollTo(300);

  act(() => screen.getByRole("button", { name: "Jump" }).click());
  expect(box.scrollTop).toBe(600);
  expect(screen.getByText("at bottom")).toBeInTheDocument();

  change();
  expect(box.scrollTop).toBe(800);
});
