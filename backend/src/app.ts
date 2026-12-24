import express, { type Express } from "express";
import { spikeRouter } from "./routes/spike.js";

// External services (session store, AI gateway...) are added here in later tasks.
export type AppDeps = Record<string, never>;

export function createApp(_deps: AppDeps): Express {
  const app = express();

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(spikeRouter);

  return app;
}
