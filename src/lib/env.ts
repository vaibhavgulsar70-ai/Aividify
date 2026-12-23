import "server-only";

function read(name: string) {
  return process.env[name]?.trim() || undefined;
}

export function requireEnv(name: string): string {
  const value = read(name);
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const env = {
  get appUrl() {
    return (read("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get stripeSecret() {
    return read("STRIPE_SECRET_KEY");
  },
  get stripeWebhookSecret() {
    return read("STRIPE_WEBHOOK_SECRET");
  },
  get anthropicKey() {
    return read("ANTHROPIC_API_KEY");
  },
  /** Providers can only reach a public https address, so webhooks are skipped in local development. */
  get webhooksReachable() {
    const url = new URL(this.appUrl);
    return url.protocol === "https:" && url.hostname !== "localhost";
  },
};

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
