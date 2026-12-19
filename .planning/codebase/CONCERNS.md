# Codebase Concerns

Baseline 3ce78c3, 2026-12-18. Observations describe the checkout before repairs.

## Known bugs

- Local GET /api/v1/dashboard without a bearer returned 401. A synthetic bearer returned 500 with the example configuration. The API URL and keys for Supabase and both Vite Supabase variables were blank. In apps/api/src/lib/supabase.ts the user client throws before token verification. The global handler in apps/api/src/server.ts maps this to a generic 500. Missing service credentials can also fail otherwise valid reads because apps/api/src/middleware/auth.ts eagerly builds the admin client. Distinguish configuration failure from unauthorized access.
- The historical Supabase invalid_credentials response remains unexplained. apps/web/src/lib/supabase/client.ts fails before sign-in on empty configuration. Confirm both apps use the same project and public key and verify email confirmation and password flow with a disposable test identity. Do not log credentials or change live users.
- apps/api/src/routes/dashboard.ts discards errors from all six PostgREST responses and substitutes zero for unavailable counts. A database outage can resemble an empty workspace. Surface a retryable error.
- apps/api/src/middleware/auth.ts maps query failures to membership absence and picks an unordered first membership. Verify workspace selection against the authenticated user before each operation.

## Security considerations

- supabase/migrations/001_initial_schema.sql enables RLS and restricts membership reads to the caller. Keep these controls and bearer verification via getUser. Never select membership solely by a client-provided workspace ID.
- The investigation insert policy checks creator and membership but the project foreign key has no workspace constraint. Enforce project ownership in SQL as well as in the API.
- Direct integration writes by administrators can misrepresent connection status. Only permit trusted verification paths to set connected status.
- Service role clients bypass RLS. Scope every privileged read or write to a verified membership. Replace raw exception logging with sanitized diagnostics.

## Tech debt and fragile areas

- The insert trigger provisions personal workspaces only for new auth users. Existing accounts with no workspace need a safe creation path. Owner deletion is restricted by the workspaces foreign key. Require transfer or an explicit retention workflow.
- Dotenv depends on process directory. Run the API from its workspace and configure the web app before building. Avoid multiple browser auth clients.

## Performance and scaling

Six dashboard requests run concurrently. Exact counts can become expensive for large workspaces. Measure query plans on representative tenant data before introducing aggregates. Capacity and provider limits have not been measured.

## Dependencies and missing features

Supabase Auth and PostgREST availability are essential. Add explicit handling for upstream outages. Membership administration, profile editing, workspace selection and notifications are absent in the initial schema or API.

## Test coverage gaps

Prioritize rejected, expired and valid sessions, post-provisioning reads, users in two workspaces, unauthorized workspace selection, database errors and empty counts. Exercise RLS directly with isolated identities and test API routes separately. Existing crypto and redaction tests do not cover these paths.
