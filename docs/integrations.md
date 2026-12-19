# Connecting diagnostic providers

Apply the forward migrations including 003 and 006 before accepting requests. Configure the API with a dedicated CREDENTIAL_ENCRYPTION_KEY containing base64 for 32 random bytes. Retain it in a secret manager separate from backups. Losing it requires reconnecting providers. Never put provider secrets in Vite configuration.

## GitHub

Configure GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET and a separate random GITHUB_OAUTH_STATE_SECRET. Set both the callback and setup URL to the HTTPS API origin followed by /api/v1/github/callback. Enable **Request user authorization (OAuth) during installation**. A callback without the code and installation ID is rejected. Use read access to repository metadata, contents and checks. For organization installations grant read access to Members for the administrator check. Select only diagnostic repositories. There is no webhook listener.

Deploy the API and web client on the same site to support the HttpOnly SameSite=Lax state cookie. Put the primary web URL first in WEB_ORIGIN. A workspace owner or administrator starts installation from Settings. Complete the browser flow within ten minutes. Only the personal account owner or an active organization administrator can authorize the installation. Verification checks up to 1,000 accessible installations. Disconnect removes the workspace link. Uninstall in GitHub to revoke provider access.

## Provider access

In Settings an administrator can verify and replace workspace credentials. Use a least-privilege token and optionally specify a Vercel team. Members can read deployment diagnostics available to that token. Choose a Supabase project after discovery. The Management token needs project list and analytics log access. Members only receive the selected project and its bounded logs. Updating the project requires reconnecting. OpenAI verification checks model listing, which cannot establish generation quota.

## REST operations

All paths below are relative to /api/v1. Browser requests use the Supabase bearer and selected X-Workspace-Id. The OAuth callback validates browser state and the GitHub grant separately.

- GET /github/install returns the installation URL. DELETE /github/connection removes the link.
- GET /github/repos, /github/repos/:owner/:repo/branches and /github/repos/:owner/:repo/commits accept a positive page number, 100 records per page.
- GET /vercel/projects returns projects and the next until cursor. GET /vercel/deployments accepts projectId and limit from 1 to 20. Append /:id or /:id/events for details or bounded build events.
- POST /supabase/discover accepts apiKey and returns project IDs and names without saving the token. GET /supabase/projects and /supabase/logs use saved access.
- GET /settings exposes configuration metadata. GET /integrations/health probes access. Failed verification can indicate a provider outage or lost authorization.
- POST /settings/credentials accepts provider and apiKey, plus teamId for Vercel or required projectRef for Supabase. DELETE /settings/credentials?provider=vercel removes that credential. Other valid providers are openai and supabase. POST /settings/ai-provider accepts OpenAI through the same validation.
- POST /mcp-tokens accepts a client name and returns the bearer once. GET /mcp-tokens lists metadata. DELETE /mcp-tokens?id=UUID revokes access. Ten live tokens per workspace, each valid for 90 days. Store the returned bearer securely.

## Staging acceptance

Use isolated accounts and synthetic evidence. Confirm a foreign GitHub installation fails, a selected private repository is readable and an excluded repository is inaccessible. Check that expired Vercel tokens report unavailable and that project filters exclude unrelated deployments. Compare one Supabase query with the selected project's recent logs. Confirm redaction before sharing output. Issue a test MCP token, list projects, revoke it, and expect HTTP 401 on reuse. Remove test credentials and uninstall the test app. No production credentials are needed for the local fixture tests.
