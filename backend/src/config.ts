export type Config = {
  cloudflare: { accountId: string; apiKey: string } | null; // null: no key
  vercel: boolean; // the AI of Vercel, used when Cloudflare cannot answer
  port: number;
  production: boolean;
  databaseUrl: string | null; // null: keep data in memory
};

// Reads the settings once at startup, so a missing variable stops the app immediately.
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === "production" || env.VERCEL !== undefined;
  const port = Number(env.PORT ?? 3001);
  // Not required: without them only the AI features fail, and the rest of the app keeps working.
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiKey = env.CLOUDFLARE_API_TOKEN?.trim();
  const cloudflare = accountId && apiKey ? { accountId, apiKey } : null;
  // No key: what runs on Vercel gets a token. `vercel env pull` gets one for a developer's machine.
  const vercel = env.VERCEL !== undefined || Boolean(env.VERCEL_OIDC_TOKEN);
  const settings = { port, production, cloudflare, vercel };

  // The "Transaction pooler" connection string of Supabase. Optional on a developer's machine.
  const databaseUrl = env.DATABASE_URL?.trim() || null;
  if (production && !databaseUrl) throw new Error("Missing environment variables: DATABASE_URL");

  return { ...settings, databaseUrl };
}
