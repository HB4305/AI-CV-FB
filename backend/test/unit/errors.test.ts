import { describe, expect, it } from "vitest";
import { AppError, toApiError } from "../../src/errors.js";

describe("toApiError", () => {
  it("describes a known error", () => {
    expect(toApiError(new AppError("NO_FILE"))).toEqual({
      status: 400,
      body: { code: "NO_FILE", message: "Please choose a PDF file.", retryable: false },
    });
  });

  it("says how long to wait when that is known", () => {
    const { status, body } = toApiError(new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds: 60 }));
    expect(status).toBe(429);
    expect(body).toMatchObject({ retryable: true, retryAfterSeconds: 60 });
  });

  it.each([
    ["an unknown error", new Error("secret detail")],
    ["a value that is not an Error", "secret detail"],
    ["the cause of a known error", new AppError("INTERNAL", { cause: new Error("secret detail") })],
  ])("hides the details of %s", (_case, error) => {
    const result = toApiError(error);
    expect(result).toEqual({
      status: 500,
      body: {
        code: "INTERNAL",
        message: "Something went wrong. Please try again.",
        retryable: true,
      },
    });
    expect(JSON.stringify(result)).not.toContain("secret detail");
  });
});
