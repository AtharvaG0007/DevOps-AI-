# DevOps AI

Evidence-based AI developer operations for teams that ship software.

DevOps AI connects GitHub, Vercel and Supabase diagnostics, then uses a customer-selected AI provider to investigate software delivery failures and recommend verifiable next steps. It is designed as a standalone SaaS and as a workspace-scoped remote MCP server.

## What is implemented

- React 19 + Vite application with React Router and responsive workspace pages.
- Node.js + Express.js backend with a REST API.
- Supabase email/password authentication and personal workspace provisioning trigger.
- Multi-tenant PostgreSQL schema with row-level security.
- GitHub App installation flow, short-lived installation tokens and repository discovery.
- Add an authorised GitHub repository as a workspace project.
- Encrypted credential storage using AES-256-GCM for OpenAI, Vercel and Supabase tokens.
- Vercel recent deployment and failed build-event retrieval, including optional team scoping.
- Supabase unified logs retrieval using the current Management API `/analytics/endpoints/logs` endpoint and a bounded one-hour window.
- BYOK OpenAI investigation workflow using Vercel deployments, optional GitHub commit context and Supabase logs.
- Authenticated stateless MCP endpoint with workspace-scoped bearer tokens.
- MCP tools: `get_workspace_overview`, `list_projects`, `list_github_repositories`, `list_vercel_deployments`, `get_failed_vercel_build_events`, `supabase_get_recent_logs`.
- CI workflow for typecheck, lint and production build.

## Technology Stack

- React 19
- Vite
- TypeScript
- React Router
- Node.js
- Express.js
- Supabase Auth
- PostgreSQL
- Row Level Security (RLS)
- GitHub App + installation access tokens
- Vercel REST API
- Supabase Management API
- OpenAI API (customer-provided key in the first BYOK adapter)
- MCP TypeScript server SDK v2 with its Node HTTP adapter
- GitHub Actions

## Local Development

Requirements: Node.js 22 LTS and npm.

Clone the repository:

```bash
git clone https://github.com/AtharvaG0007/DevOps-AI-.git
cd DevOps-AI-
```

Configure environment files:

```bash
cp apps/web/.env.example apps/web/.env
cp apps/api/.env.example apps/api/.env
```

Install dependencies:

```bash
npm ci
```

Start the frontend and API. In a second terminal run `npm run worker` after configuring the API environment and database. See [worker operations](docs/investigation-worker.md).

```bash
npm run dev
```

Local development URLs:

- Frontend: http://localhost:5173
- Backend: http://localhost:5000
- Health check: http://localhost:5000/api/v1/health

## Supabase Setup

1. Create a Supabase project.
2. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `apps/web/.env`.
3. Put `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and the server-only `SUPABASE_SERVICE_ROLE_KEY` in `apps/api/.env`.
4. Follow [migration preflight and recovery](docs/migrations.md). Apply only pending migrations, in order.
5. Enable email/password authentication and confirmation. Configure SMTP, then allow the application paths `/auth/confirm` and `/auth/reset` as redirect destinations.
6. Add the local and deployed application URLs to Supabase Auth URL configuration.
7. Keep the service-role key private. Server routes must check the signed-in user's workspace membership before accessing protected data.

## GitHub App Setup

Create a GitHub App in GitHub Developer Settings.

- Homepage URL: your application URL.
- Setup URL: `https://YOUR_API_DOMAIN/api/v1/github/callback`.
- Webhook: disabled for the first read-only integration.
- Repository permissions: Metadata (read), Contents (read), Checks (read), Actions (read, if workflow diagnostics are needed).
- Install the app only on repositories the customer wants DevOps AI to inspect.

Configure the same callback URL for user authorization and enable OAuth during installation. Set `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` and a separate high-entropy `GITHUB_OAUTH_STATE_SECRET` on the server. See [provider verification](docs/integrations.md).

For local development, the PEM may be stored with escaped newlines.

## Connect Vercel and Supabase

After signing in, open `/settings`.

- OpenAI: provide an API key for the first AI investigation adapter.
- Vercel: provide a least-privilege Vercel token with access to the projects whose deployments should be inspected. For team-owned projects, also provide the optional Vercel Team ID.
- Supabase: provide a scoped Management API token with analytics log read permission and the exact project reference. The logs query is limited to the most recent hour by this implementation.

Credentials are encrypted using AES-256-GCM before storage.

Generate a 32-byte key with:

```bash
openssl rand -base64 32
```

Set the result as `CREDENTIAL_ENCRYPTION_KEY` in `apps/api/.env`.

Back it up securely. Rotating this key requires a planned credential re-encryption migration. Do not simply replace it after customers have saved credentials.

## MCP Connection

1. Sign in and open `/settings`.
2. Create an MCP access token. Copy it immediately; it is displayed only once.
3. Configure a compatible MCP client to connect to:

```text
https://YOUR_API_DOMAIN/api/v1/mcp
```

4. Set the Authorization header to `Bearer YOUR_DEVAI_TOKEN`.
5. For browser-based clients, add their exact origins to `MCP_ALLOWED_ORIGINS`. Do not use a wildcard.

The MCP token is stored as a SHA-256 hash, scoped to one workspace, expires after 90 days and is shown only once. The settings UI lists active tokens and supports revocation. Requests are throttled per workspace.

## API Routes

- `GET /api/v1/health` — service health check.
- `GET|POST /api/v1/projects` — list projects and add an authorised repository.
- `GET|POST /api/v1/investigations` — create and list investigations.
- `GET /api/v1/investigations/:id` — retrieve investigation details.
- `/api/v1/github/*` — GitHub installation, callback, disconnect and repository listing.
- `GET /api/v1/vercel/deployments` — retrieve Vercel deployment information.
- `GET /api/v1/supabase/logs` — retrieve Supabase diagnostic logs.
- `GET /api/v1/settings` — retrieve integration settings.
- `POST|DELETE /api/v1/settings/credentials` — manage encrypted credentials.
- `POST /api/v1/settings/ai-provider` — configure an AI provider.
- `GET|POST|DELETE /api/v1/mcp-tokens` — create, list and revoke workspace tokens.
- `GET|POST|DELETE /api/v1/mcp` — workspace-scoped MCP endpoint.

See [REST contracts](docs/api.md), [product requirements](docs/PRD.md), [technical decisions](docs/TRD.md) and [release checks](docs/deployment.md).

## Product Status

The MVP has no subscription plans, billing flow or usage-based access limits. Customers provide their own AI provider key.

Usage tracking and rate limiting may be retained for operational monitoring and abuse protection. They are not subscription billing or paid access quotas.

## Security and Production Readiness

This is an actively developed MVP foundation, not a production-certified service.

Before a public launch:

- Complete automated tests for authentication, RLS tenant isolation, token revocation and every integration.
- Add OAuth-based provider connections where practical.
- Rotate and revoke credentials safely.
- Verify MCP token listing, revocation, expiration, rate limiting and origin controls.
- Exercise worker failover and multi-replica rate limiting under load.
- Add AI provider settings for more than OpenAI and verify model availability.
- Add webhook signature verification before processing provider events.
- Add monitoring, structured logs, backups, retention controls and incident response.
- Review prompt-injection risks in repository files and logs. Tool output is untrusted input.
- Keep all integration actions read-only until an explicit approval and audit workflow is implemented.

## CI

GitHub Actions is configured to run:

```bash
npm ci
npm run typecheck
npm run test
npm run test:db
npm run lint
npm run build
```

A green CI run verifies code checks only. It does not replace live Supabase, GitHub App, Vercel, Supabase Management API, MCP-client or production security testing.
## Engineering handoff

See [developer tooling](docs/development.md), [browser verification](e2e/README.md) and [project state](.planning/STATE.md). Use a disposable staging tenant before enabling live connections.
