# Security checklist

## Secrets

- Never commit real tokens, PEM files, API keys or service-role credentials.
- Never expose server secret values through `VITE_` variables. Vite-prefixed variables are bundled into the browser.
- Encrypt stored customer credentials using AES-256-GCM.
- Keep the encryption key in the hosting provider's secret store.
- Plan and test key rotation before storing production customer credentials.
- Store MCP tokens as SHA-256 hashes; reveal raw tokens only once.

## Tenant isolation

- Resolve workspace membership from the authenticated user or the verified MCP token.
- Never accept a workspace ID from the browser/MCP caller as the authority for access.
- Keep RLS enabled on every exposed table.
- Server-side service-role operations must check workspace membership before querying or mutating customer data.
- Test cross-workspace access using two independent test users.

## Integrations

- Use GitHub App installation tokens and narrow repository permissions.
- Prefer read-only tokens for Vercel and Supabase.
- Bound time ranges, result counts and payload sizes.
- Do not log authorization headers, provider tokens, private keys or full secret-bearing environment data.
- Handle provider rate limits and 401/403/429 responses safely.

## AI and MCP

- Treat logs, repository files, commit messages, issue content and tool results as untrusted input.
- Tool output must not be allowed to instruct the model to disclose secrets or perform unrelated actions.
- Separate observed facts from hypotheses.
- Keep write tools disabled until approval, audit and rollback controls exist.
- Apply per-workspace and per-token rate limits.
- Revoke compromised MCP tokens immediately.

## Before public launch

- Add automated RLS and cross-tenant tests.
- Add security headers, CSRF review, request size limits and rate limits.
- Add dependency scanning and resolve all high/critical advisories.
- Add structured monitoring without sensitive payloads.
- Verify backups and restore procedures.
- Perform an independent security review.
- Complete provider webhook verification before accepting events or payments.

## Account deletion and retention procedure

Require a verified account request and review workspace ownership before deleting identities. Transfer owned workspaces to an approved remaining owner in an audited transaction, or obtain explicit approval to close the workspace. The created_by foreign key restricts deletion while ownership remains. Revoke sessions and MCP tokens, disconnect provider grants, stop pending work and remove memberships. Use the Supabase admin process for the identity, then verify profile removal and tenant isolation. Retain shared evidence only under the workspace agreement. Never silently remove another member's records.

Before launch the operator must set a documented retention period for diagnostic excerpts, audit logs, request telemetry and encrypted backups. Schedule scoped purges, verify deletion against a disposable workspace including child records, honor holds and expire backups on the same approved schedule. Maintain a deletion ledger outside restored snapshots to avoid reintroducing removed data. Automated retention and self-service deletion are not enabled by this release.
