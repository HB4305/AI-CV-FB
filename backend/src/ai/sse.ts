// Reads a Server-Sent Events body and yields the value of each "data:" line.
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  // One decoder for the whole body: with `stream: true` it keeps the first bytes of a
  // character until the rest arrives, so Vietnamese letters are never broken.
  const decoder = new TextDecoder();
  let pending = "";

  // Leaving this loop early also cancels the body, which closes the connection.
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? ""; // the last piece has not ended yet

    for (const line of lines) {
      if (!line.startsWith("data:")) continue; // blank lines, ": comments", "event:"
      yield line.replace(/\r$/, "").slice("data:".length).replace(/^ /, "");
    }
  }
}
