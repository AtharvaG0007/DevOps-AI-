import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function configurationError(url?: string, key?: string) {
  if (!url?.trim() || !key?.trim())
    return "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the web environment, then restart or rebuild the app.";
  try {
    const parsed = new URL(url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if (
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:"))
    )
      throw Error();
  } catch {
    return "Check VITE_SUPABASE_URL. Use the HTTPS project URL or a local development server.";
  }
  if (key.startsWith("sb_secret_"))
    return "Remove the private key from the web environment and rotate it immediately.";
  if (key.split(".").length === 3) {
    try {
      const payload = JSON.parse(
        atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
      );
      if (payload.role !== "anon")
        return "Use the public anon key. Rotate any private key included in a web build.";
    } catch {
      return "Check the public Supabase key.";
    }
  }
  return null;
}

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const configIssue = configurationError(url, key);
let client: SupabaseClient | undefined;

export function createSupabaseBrowserClient() {
  if (configIssue) throw new Error(configIssue);
  // Share a single session, auth listener and token refresh cycle across routes.
  return (client ??= createClient(url, key, { auth: { flowType: "pkce" } }));
}
