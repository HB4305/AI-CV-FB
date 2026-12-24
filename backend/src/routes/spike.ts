// Temporary route for Task 2: checks streaming and disconnects on Vercel.
import { setTimeout as sleep } from "node:timers/promises";
import { waitUntil } from "@vercel/functions";
import { Router } from "express";

const TICKS = 10;

async function saveAfterDisconnect(): Promise<void> {
  await sleep(500);
  console.log("spike: saved after disconnect");
}

export const spikeRouter = Router();

spikeRouter.get("/api/spike/stream", async (_req, res) => {
  let disconnected = false;

  // "close" also fires after a normal end, so check whether the response finished.
  res.on("close", () => {
    if (res.writableFinished) return;
    disconnected = true;
    waitUntil(saveAfterDisconnect());
  });

  res.setHeader("Content-Type", "text/plain; charset=utf-8");

  for (let tick = 1; tick <= TICKS; tick++) {
    if (disconnected) return;
    console.log(`spike: tick ${tick}`);
    res.write(`tick ${tick}\n`);
    await sleep(1000);
  }

  res.end();
});
