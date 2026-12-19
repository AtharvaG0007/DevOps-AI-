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

## Release and recovery

1. Use Node 22 and npm ci. Set up the [provider callback and OAuth credentials](integrations.md). Enable email confirmation and register /auth/reset in addition to /auth/confirm. Use HTTPS, same-site API and web origins, and a proxy that strips untrusted forwarding headers. The API currently uses the direct peer for its IP limiter. At a shared ingress enforce per-client limits there and load-test the aggregate API cap.
2. Back up the database and key material separately. Check [migration preflight](migrations.md) in a disposable staging environment. Stop new writes during incompatible upgrades, drain workers, apply pending SQL in sequence and refresh PostgREST. Never replay 002 over production.
3. Run npm run build. Start npm run start -w apps/api and [the supervised worker](investigation-worker.md) independently. Check GET /api/v1/health for liveness and GET /api/v1/ready for configuration and database access. Readiness cannot establish provider permissions or worker availability.
4. Deploy the static web bundle after verifying the API. Check the complete staging flow, including two independent workspaces, email links, an authorized failed build and a revoked MCP token. Verify status and citations in the stored investigation.
5. Collect structured request IDs, routes, HTTP status and latency. Strip query strings in proxy logs because OAuth callbacks contain codes. Alert on sustained 5xx errors, elevated 429s, stopped workers, expired leases and growing queue age. Never send request or response bodies to logs.
6. On regression pause intake and drain workers. Roll back matched web, API and worker artifacts if compatible with current grants. Otherwise isolate the deployment, restore the verified pre-release snapshot into a separate database, reconcile newer writes and verify tenant checks before switching. Rotate exposed credentials and revoke affected sessions. No deployment is performed by the test workflow.
