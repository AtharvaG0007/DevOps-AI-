# Deployment

Deploy the Vite frontend and Express API separately. Build both from the repository root with `npm run build`; `npm run dev` starts both local servers.

## Frontend

Build and publish `apps/web/dist` to a static host with SPA fallback to `index.html`. Configure `VITE_API_URL` as the public API origin plus `/api/v1`, and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` at build time. These are public browser values; never place a service-role key here.

## API

Run the compiled `apps/api/dist/server.js` with Node.js 20.19 or newer. Configure the variables in `apps/api/.env.example` in the API host. Keep Supabase service-role, GitHub app private key, encryption key, and provider tokens in the host's secret manager. Set `WEB_ORIGIN` to the exact frontend origin. For MCP browser clients, allow only their exact origins in `MCP_ALLOWED_ORIGINS`.

The health route is `GET /api/v1/health`. GitHub App Setup URL should be `https://YOUR_API_DOMAIN/api/v1/github/callback`; configure the frontend origin as the Supabase Auth site URL and allow `/auth/confirm` as a callback.

## Data and integrations

Apply existing SQL files in `supabase/migrations` to the existing Supabase project. This migration does not recreate tables or reset data. Verify RLS policies and the workspace provisioning trigger before enabling signups.

For production smoke testing, use dedicated test accounts and installations: sign in by password and magic link, verify workspace ownership, install GitHub and check repository scope, save and retrieve OpenAI/Vercel/Supabase credentials, run an investigation, exercise the MCP tools, revoke the MCP token, and confirm cross-workspace reads are denied. Live provider checks require credentials and are not covered by local compilation.
