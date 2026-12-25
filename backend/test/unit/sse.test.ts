import { describe, expect, it } from "vitest";
import { readSse } from "../../src/ai/sse.js";

// A response body that delivers the given pieces one at a time.
function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

const bytes = (text: string) => new TextEncoder().encode(text);

async function collect(values: AsyncIterable<string>): Promise<string[]> {
  const result: string[] = [];
  for await (const value of values) result.push(value);
  return result;
}

const read = (...chunks: string[]) => collect(readSse(streamOf(chunks.map(bytes))));

describe("readSse", () => {
  it("keeps characters split across chunks", async () => {
    const oneByOne = Array.from(bytes("data: Tiếng Việt\n\n"), (b) => Uint8Array.of(b));

    expect(await collect(readSse(streamOf(oneByOne)))).toEqual(["Tiếng Việt"]);
  });

  it("reads two events from one chunk", async () => {
    expect(await read("data: one\n\ndata: two\n\n")).toEqual(["one", "two"]);
  });

  it("accepts CRLF line endings, even when split between chunks", async () => {
    expect(await read("data: one\r", "\n\r\ndata: two\r\n\r\n")).toEqual(["one", "two"]);
  });

  it("skips comments and other fields", async () => {
    expect(await read(": keep-alive\n\nevent: message\ndata: one\n\n")).toEqual(["one"]);
  });

  it("removes only one space after the colon", async () => {
    expect(await read("data:no-space\n\ndata:  two-spaces\n\n")).toEqual([
      "no-space",
      " two-spaces",
    ]);
  });

  it("drops a last line that was cut off", async () => {
    expect(await read("data: one\n\ndata: tw")).toEqual(["one"]);
  });

  it("cancels the body when the reader stops early", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes("data: one\n\n"));
      },
      cancel() {
        cancelled = true;
      },
    });

    for await (const value of readSse(body)) {
      expect(value).toBe("one");
      break;
    }

    expect(cancelled).toBe(true);
  });
});
