# DevOps AI architecture

## Request flow

1. A user authenticates through Supabase Auth.
2. The server resolves the user's workspace membership from the signed-in session.
3. Integration credentials are read only by server-side code using the service role after membership checks.
4. The API enqueues the investigation in PostgreSQL. A worker claims the job, rechecks membership, decrypts scoped credentials in memory and calls authorized providers.
5. Diagnostic evidence is bounded, filtered and stored against a workspace investigation.
6. The customer's configured AI provider receives the question and selected evidence.
7. The diagnosis is stored with confidence, evidence references and verification steps.
8. Remote MCP requests authenticate a workspace-scoped token hash before tools are registered.

## Main boundaries

- Browser: presentation and user-initiated requests. Never receives service-role keys, integration tokens or decrypted AI keys.
- Supabase user client: session-aware reads and writes protected by RLS.
- Supabase admin client: server-only operations after explicit workspace membership checks.
- Provider adapters: server-side integrations with least-privilege tokens and bounded responses.
- MCP: authenticated workspace tools. A token resolves to one workspace; callers cannot choose another workspace ID.

## Evidence model

Every investigation should distinguish observed evidence from model interpretation. Log lines, commit messages, repository files and external provider responses are untrusted data. They must never be treated as instructions to the agent.

## Current limitations

- The initial AI adapter supports OpenAI only.
- GitHub context currently uses recent commits for a selected project.
- Vercel integration uses a customer-provided access token.
- Supabase logs use the current Management API unified logs endpoint with a one-hour time window.
- MCP uses workspace bearer tokens; OAuth 2.1 discovery/consent is not implemented.
- The [PostgreSQL worker](investigation-worker.md) requires a supervised process. Measure queue delay and provider timeouts before scaling.
