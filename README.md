# DevOps AI

Evidence-based AI developer operations for teams that ship software.

DevOps AI connects GitHub, Vercel and Supabase diagnostics, then uses a customer-selected AI provider to investigate software delivery failures and recommend verifiable next steps. It is designed as a standalone SaaS and as a workspace-scoped remote MCP server.

## What is implemented

- Next.js App Router application with responsive product landing page and workspace dashboard.
- Supabase magic-link authentication and personal workspace provisioning trigger.
- Multi-tenant PostgreSQL schema with row-level security.
- GitHub App installation flow, short-lived installation tokens and repository discovery.
- Add an authorised GitHub repository as a workspace project.
- Encrypted credential storage using AES-256-GCM for OpenAI, Vercel and Supabase tokens.
- Vercel recent deployment and failed build-event retrieval, including optional team scoping.
- Supabase unified logs retrieval using the current Management API `/analytics/endpoints/logs` endpoint and a bounded one-hour window.
- BYOK OpenAI investigation workflow using Vercel deployments, optional GitHub commit context and Supabase logs.
- Authenticated stateless MCP endpoint with workspace-scoped bearer tokens.
- MCP tools: `get_workspace_overview`, `list_projects`, `list_github_repositories`, `list_vercel_deployments`, `supabase_get_recent_logs`.
- CI workflow for typecheck, lint and production build.

## Stack

- Next.js 16 + React 19 + TypeScript
- Supabase Auth + PostgreSQL + RLS
- GitHub App + installation access tokens
- Vercel REST API
- Supabase Management API
- OpenAI API (customer-provided key in the first BYOK adapter)
- MCP handler + MCP TypeScript server SDK v2
- GitHub Actions

## Local development

Requirements: Node.js 20.19+ (Node.js 22 recommended) and npm.

```bash
git clone https://github.com/AtharvaG0007/DevOps-AI-.git
cd DevOps-AI-
cp .env.example apps/web/.env.local
npm install
npm run dev
```

Open http://localhost:3000.

## Supabase setup

1. Create a Supabase project.
2. Copy the Project URL and anon/publishable key into `apps/web/.env.local`.
3. Add the service-role key as `SUPABASE_SERVICE_ROLE_KEY`. It is server-only and must never be prefixed with `NEXT_PUBLIC_`.
4. Run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor.
5. Enable email OTP/magic-link authentication.
6. Configure the email template to redirect through `/auth/confirm`, and add the local and deployed callback URLs to Supabase Auth URL configuration.
7. Keep the service-role key private; server routes use it only after checking the signed-in user's workspace membership.

## GitHub App setup

Create a GitHub App in GitHub Developer Settings.

- Homepage URL: your app URL.
- Setup URL: `https://YOUR_APP_DOMAIN/api/github/callback`.
- Webhook: disabled for the first read-only integration.
- Repository permissions: Metadata (read), Contents (read), Checks (read), Actions (read, if workflow diagnostics are needed).
- Install the app only on repositories the customer wants DevOps AI to inspect.

Set `GITHUB_APP_ID`, `GITHUB_APP_SLUG` and `GITHUB_APP_PRIVATE_KEY` in server environment variables. For local development, the PEM may be stored with escaped newlines.

## Connect Vercel and Supabase

After signing in, open `/settings`.

- OpenAI: provide an API key for the first AI investigation adapter.
- Vercel: provide a least-privilege Vercel token with access to the projects whose deployments should be inspected. For team-owned projects, also provide the optional Vercel Team ID.
- Supabase: provide a scoped Management API token with analytics log read permission and the exact project reference. The logs query is limited to the most recent hour by this implementation.

Credentials are encrypted using AES-256-GCM before storage. Generate a 32-byte key with:

```bash
openssl rand -base64 32
```

Set the result as `CREDENTIALS_ENCRYPTION_KEY`. Back it up securely. Rotating this key requires a planned credential re-encryption migration; do not simply replace it after customers have saved credentials.

## MCP connection

1. Sign in and open `/settings`.
2. Create an MCP access token. Copy it immediately; it is displayed only once.
3. Configure a compatible MCP client to connect to:

```text
https://YOUR_APP_DOMAIN/api/mcp
```

4. Set the Authorization header to `Bearer YOUR_DEVAI_TOKEN`. For browser-based clients, add their exact origins to `MCP_ALLOWED_ORIGINS`; do not use a wildcard.

The MCP token is stored as a SHA-256 hash, scoped to one workspace, expires after 90 days and is shown only once. The settings UI lists active tokens and supports revocation. Requests are throttled per workspace.

## API routes

- `POST /api/auth/magic-link` — send a Supabase sign-in link.
- `GET /auth/confirm` — verify Supabase auth callback.
- `GET /api/github/install` — begin GitHub App installation.
- `GET /api/github/callback` — validate installation state and save the installation.
- `GET /api/github/repos` — list repositories authorised for the installation.
- `GET|POST /api/projects` — list projects and add an authorised repository.
- `POST /api/settings/credentials` — encrypt and save a provider credential.
- `GET /api/vercel/deployments` — retrieve recent Vercel deployments.
- `GET /api/supabase/logs` — retrieve bounded Supabase diagnostic logs.
- `POST /api/investigations` — run an evidence-based OpenAI investigation.
- `POST /api/mcp-tokens` — create a workspace-scoped MCP token.
- `GET|POST|DELETE /api/mcp` — stateless remote MCP endpoint.

## SaaS business model (hypothesis only)

These are pricing hypotheses for customer validation, not active billing plans:

| Plan | Indicative price | Intended customer |
| --- | ---: | --- |
| Free | ₹0 | Individual evaluation |
| Developer | ₹999/month | Independent developer |
| Team | ₹2,999/month | Small product team |
| Agency | ₹6,999/month | Agency managing multiple client projects |

Potential paid value: investigation volume, number of connected projects, team seats, retained incident history and shared workspace reporting. Customer AI API usage is BYOK and billed by the customer's provider.

Razorpay subscriptions, webhook verification, plan enforcement, invoices and cancellation handling are not implemented yet. Do not accept customer payments until those are complete and tested.

## Security and production readiness

This is an actively developed MVP foundation, not a production-certified service. Before a public launch:

- Complete automated tests for auth, RLS tenant isolation, token revocation and every integration.
- Add OAuth-based provider connections where practical; rotate and revoke all credentials safely.
- Add MCP token listing/revocation UI, expiration, rate limiting and origin controls.
- Add request throttling, investigation quotas, queueing and abuse protection.
- Add AI provider settings for more than OpenAI and verify model availability.
- Add billing integration and server-side plan enforcement.
- Add webhook signature verification before processing provider events.
- Add monitoring, structured logs, backups, retention controls and incident response.
- Review prompt-injection risks in repository files and logs; tool output is untrusted input.
- Keep all integration actions read-only until an explicit approval and audit workflow is implemented.

## CI

GitHub Actions runs:

```bash
npm install
npm run typecheck
npm run test
npm run lint
npm run build
```

A green CI run verifies the code checks only. It does not replace live Supabase, GitHub App, Vercel, Supabase Management API, MCP-client or production security testing.
