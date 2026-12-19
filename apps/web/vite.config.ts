import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Reject common server credentials before Vite can embed them in public assets.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  for (const [name, raw] of Object.entries(env)) {
    const value = raw.trim();
    if (
      /SERVICE_ROLE|PRIVATE_KEY|ENCRYPTION_KEY|CLIENT_SECRET|ACCESS_TOKEN/.test(
        name,
      ) ||
      /^(sb_secret_|sk-|gh[pousr]_|github_pat_|sbp_|devai_|-----BEGIN )/.test(
        value,
      )
    ) {
      throw new Error(
        "Remove server credentials from VITE_ variables and rotate any exposed secrets.",
      );
    }
    if (value.startsWith("eyJ") && value.split(".").length === 3) {
      const claims = JSON.parse(
        Buffer.from(value.split(".")[1], "base64url").toString(),
      );
      if (claims.role !== "anon")
        throw new Error(
          "Only the public Supabase anon JWT belongs in the web build.",
        );
    }
  }
  return { plugins: [react()], server: { port: 5173 } };
});
