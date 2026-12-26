type ModelAccess = { apiKey: string; model: string } | null; // null: no key, do not use it

export type Config = {
  gemini: ModelAccess;
  cloudflare: (NonNullable<ModelAccess> & { accountId: string }) | null;
  port: number;
  production: boolean;
  redis: { url: string; token: string } | null; // null: keep data in memory
};

// Reads the settings once at startup, so a missing variable stops the app immediately.
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === "production" || env.VERCEL !== undefined;
  const port = Number(env.PORT ?? 3001);
  // Not required: without them only the AI features fail, and the rest of the app keeps working.
  const gemini = modelAccess(env.GEMINI_API_KEY, env.GEMINI_MODEL, "gemini-3.5-flash-lite");
  // Cloudflare needs the account as well as a token.
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const access = modelAccess(
    env.CLOUDFLARE_API_TOKEN,
    env.CLOUDFLARE_MODEL,
    "@cf/google/gemma-4-26b-a4b-it",
  );
  const cloudflare = access && accountId ? { ...access, accountId } : null;
  const settings = { port, production, gemini, cloudflare };

  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return { ...settings, redis: { url, token } };

  // On a developer's machine Redis is optional, but half a setup is always a mistake.
  if (!production && !url && !token) return { ...settings, redis: null };

  const missing = [
    ...(url ? [] : ["UPSTASH_REDIS_REST_URL"]),
    ...(token ? [] : ["UPSTASH_REDIS_REST_TOKEN"]),
  ];
  throw new Error(`Missing environment variables: ${missing.join(", ")}`);
}

function modelAccess(
  key: string | undefined,
  model: string | undefined,
  defaultModel: string,
): ModelAccess {
  const apiKey = key?.trim();
  return apiKey ? { apiKey, model: model?.trim() || defaultModel } : null;
}
