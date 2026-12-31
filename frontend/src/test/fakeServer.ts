// Stand-ins for the network, so tests run the real client code without a server.
import { vi } from "vitest";
import type { ChatEvent, Review } from "../api/types";

export const REVIEW: Review = {
  verdict: "A clear CV that needs more numbers.",
  strengths: [
    { title: "Clear layout", detail: "Sections are easy to find." },
    { title: "Relevant projects", detail: "They match the role." },
    { title: "Short summary", detail: "It gets to the point." },
  ],
  fixes: [
    { title: "Add numbers", detail: "Show the size of your results." },
    { title: "Group skills", detail: "Put languages and tools apart." },
    { title: "Cut old jobs", detail: "Keep the last five years." },
  ],
  rewrittenBullets: [
    { original: "Did the website.", rewritten: "Built the website.", reason: "Stronger verb." },
    { original: "Fixed bugs.", rewritten: "Fixed [X] bugs.", reason: "Shows the amount." },
  ],
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export function apiError(code: string, status: number, retryable = false): Response {
  return json({ code, message: `message for ${code}`, retryable }, status);
}

type Route = (init?: RequestInit) => Response | Promise<Response>;

// Replaces fetch. `routes` is keyed like "POST /api/review".
export function stubFetch(routes: Record<string, Route>) {
  const fetchStub = vi.fn(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    const route = routes[key];
    if (!route) throw new Error(`No fake route for ${key}`);
    return route(init);
  });
  vi.stubGlobal("fetch", fetchStub);
  const count = (key: string) =>
    fetchStub.mock.calls.filter(([path, init]) => `${init?.method ?? "GET"} ${path}` === key)
      .length;
  return { fetchStub, count };
}

// An answer to POST /api/chat that the test sends piece by piece.
export function fakeStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start: (given) => {
      controller = given;
    },
  });
  const encoder = new TextEncoder();

  return {
    signal: undefined as AbortSignal | null | undefined,
    // Used as a route. As with a real fetch, aborting the request breaks the body.
    open(init?: RequestInit) {
      this.signal = init?.signal;
      init?.signal?.addEventListener("abort", () =>
        controller.error(new DOMException("Aborted", "AbortError")),
      );
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    },
    send(...events: ChatEvent[]) {
      for (const event of events) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }
    },
    bytes(chunk: Uint8Array) {
      controller.enqueue(chunk);
    },
    close() {
      controller.close();
    },
    breakConnection() {
      controller.error(new TypeError("network error"));
    },
  };
}

// Replaces XMLHttpRequest, which only the upload uses. The test decides what happens next.
export class FakeXhr {
  static sent: FakeXhr[] = [];

  method = "";
  url = "";
  body: FormData | null = null;
  headers: Record<string, string> = {};
  status = 0;
  responseText = "";
  aborted = false;
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  send(body: FormData) {
    this.body = body;
    FakeXhr.sent.push(this);
  }

  abort() {
    this.aborted = true;
    this.onabort?.();
  }

  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total } as ProgressEvent);
  }

  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = typeof body === "string" ? body : JSON.stringify(body);
    this.onload?.();
  }
}

export function stubXhr() {
  FakeXhr.sent = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
}

export function pdf(name = "cv.pdf", size = 1_000): File {
  return new File([new Uint8Array(size)], name, { type: "application/pdf" });
}
