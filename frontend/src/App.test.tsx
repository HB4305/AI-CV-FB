import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { App } from "./App";

test("shows the app heading", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "CV Feedback" })).toBeInTheDocument();
});
