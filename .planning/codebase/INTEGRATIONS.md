# External Integrations

Scope — static audit at `3ce78c3`. A configured route does not establish a successful remote operation.

## APIs & External Services

### GitHub App

- `apps/api/src/routes/integrations.ts` provides GET /api/v1/github/install, GET /api/v1/github/repos and DELETE /api/v1/github/connection.
- `apps/api/src/lib/integrations.ts` signs an eight-minute RS256 App JWT using jose. POST to api.github.com/app/installations/{id}/access_tokens obtains an installation token.
- Repository discovery requests the first 100 installation repositories. `apps/api/src/routes/investigations.ts` retrieves commit context via api.github.com/repos/{owner}/{repo}/commits.
- Disconnect clears local linkage. GitHub installation permissions remain until revoked at GitHub.
- The callback checks owner membership and signed state but does not prove that the user controls the supplied installation. Verify user access to that installation before binding it. App token issuance alone cannot prove ownership.

### Vercel and Supabase Management

- `apps/api/src/lib/integrations.ts` calls api.vercel.com/v6/deployments with a bounded limit and optional teamId. Failure events use /v2/deployments/{id}/events. Project selection must be enforced separately from team membership.
- GET /api/v1/vercel/deployments in `apps/api/src/routes/integrations.ts` returns ten deployment summaries.
- GET /api/v1/supabase/logs uses the workspace project reference and Management PAT, independent of application Supabase Auth.
- The fixed query targets api.supabase.com/v1/projects/{ref}/analytics/endpoints/logs with edge and Postgres sources and a 100-row limit. The REST handler returns raw rows. Redact before delivery.
- HTTP clients lack explicit deadlines. Check upstream response shapes, quota and expired-token paths.

### AI and credentials

- Admin-only POST and DELETE /api/v1/settings/credentials in `apps/api/src/routes/integrations.ts` test or remove workspace credentials. Tests call OpenAI models, Vercel deployments or Supabase logs.
- `apps/api/src/lib/crypto.ts` uses a base64-encoded 32-byte key, AES-256-GCM, random 12-byte IV and authentication tag. Retain the key securely for recovery.
- `apps/api/src/routes/investigations.ts` posts to api.openai.com/v1/chat/completions using the workspace key and gpt-4o-mini. The request handler performs analysis inline.
- Access to /v1/models does not prove model invocation, billing or available quota. A stored credential does not establish ongoing health.

### MCP

- `apps/api/src/server.ts` serves stateless /api/v1/mcp via createMcpHandler and toNodeHandler.
- Admin-only /api/v1/mcp-tokens in `apps/api/src/routes/integrations.ts` returns a 32-byte random devai_ bearer token once. The database stores its SHA-256 digest. A token expires after 90 days and revocation sets revoked_at.
- The ten-token creation limit counts expired, unrevoked rows. The count and insert are separate operations.
- The request handler resolves the workspace from the token row using service credentials. Require explicit workspace filters on every query.
- Tools include get_workspace_overview, list_projects, list_github_repositories, list_vercel_deployments, get_failed_vercel_build_events and supabase_get_recent_logs.
- Global CORS accepts the combined web and MCP origins. The MCP handler sets headers for allowed origins but does not independently deny web-only origins for ordinary requests.
- REST rate limiting is per IP. MCP also counts 60 workspace requests per minute. Non-atomic usage reads and writes can miss concurrent requests and database errors.
- Redacting only the text field while spreading the remaining build event exposes unreviewed fields. Return an allowlisted representation.

## Data Storage

- `supabase/migrations/001_initial_schema.sql` defines workspaces, workspace_members, projects, integrations, integration_credentials, investigations, investigation_evidence, diagnoses, api_tokens, usage_records and audit_logs.
- `supabase/migrations/002_remove_subscriptions.sql` contains the follow-up migration. Preserve both files.
- Service role access bypasses RLS. Keep it server-side and verify workspace membership before credential operations.

## Authentication & Identity

- `apps/web/src/services/api.ts` retrieves a Supabase session, sets Authorization and includes cookies for state verification.
- `apps/api/src/middleware/auth.ts` and `apps/api/src/lib/supabase.ts` separate user and admin clients. MCP uses its own token flow.

## Monitoring & Observability

- `apps/api/src/server.ts` responds to /api/v1/health without testing database connectivity. The error handler logs raw exceptions.
- Integration mutations write audit_logs and MCP requests write usage_records. Verify persistence errors explicitly.

## CI/CD & Deployment

- `.github/workflows/ci.yml` exercises npm checks on main pushes and pull requests. It provisions no provider sandbox.
- Validate real installation, provider permissions, browser cookie behavior and revocation in a dedicated test workspace before launch.

## Environment Configuration

- Browser settings are VITE_API_URL, VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
- Server settings include SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, CREDENTIAL_ENCRYPTION_KEY, WEB_ORIGIN, MCP_ALLOWED_ORIGINS, PORT and NODE_ENV.
- GitHub requires GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY and a dedicated GITHUB_OAUTH_STATE_SECRET. Never expose these through Vite.

## Webhooks & Callbacks

- GET /api/v1/github/callback in `apps/api/src/server.ts` uses a ten-minute HMAC state and HttpOnly SameSite=Lax cookie. Production enables Secure.
- Use a single validated redirect origin. An entire comma-separated CORS list is not a valid redirect base.
- No webhook route is present. The read-only installation flow requires no webhook.
