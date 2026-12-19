import { createClient } from "@supabase/supabase-js";

export class SupabaseConfigurationError extends Error {
  constructor() {
    super("Supabase server configuration is incomplete.");
    this.name = "SupabaseConfigurationError";
  }
}

function configuration(
  name: "SUPABASE_SERVICE_ROLE_KEY" | "SUPABASE_ANON_KEY",
) {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env[name]?.trim();
  if (!url || !key || !URL.canParse(url))
    throw new SupabaseConfigurationError();
  const parsed = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:"))
  ) {
    throw new SupabaseConfigurationError();
  }
  return { url, key };
}

const auth = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};

export function adminClient() {
  const { url, key } = configuration("SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth });
}

export function userClient(token: string) {
  const { url, key } = configuration("SUPABASE_ANON_KEY");
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth,
  });
}
