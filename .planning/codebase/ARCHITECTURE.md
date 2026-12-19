# Architecture

Static audit of commit `3ce78c3`. Provider availability and deployed schema are unverified.

## System Overview

```text
Browser ── Supabase Auth
   └── Express /api/v1 ── user-scoped PostgREST ── PostgreSQL with RLS
MCP ───────┘      ├────── service-role client ──── PostgreSQL
                  └────── GitHub / Vercel / Supabase Management / OpenAI
```

## Component Responsibilities

| Boundary | Source | Responsibility |
|---|---|---|
| SPA | `apps/web/src/main.tsx` | Route registration and session guard |
| Pages | `apps/web/src/pages/Pages.tsx` | Forms, state, workflow navigation, rendering |
| Transport | `apps/web/src/services/api.ts` | Session token lookup, credentialed requests, JSON parsing |
| HTTP server | `apps/api/src/server.ts` | CORS, global limiter, routing, GitHub callback and MCP |
| Auth | `apps/api/src/middleware/auth.ts` | Resolve bearer through Supabase Auth, retrieve first membership, gate administrative routes |
| Storage | `apps/api/src/lib/supabase.ts` | User and service-role clients |
| Providers | `apps/api/src/lib/integrations.ts` | Installation JWT exchange, deployment and log queries, redaction |
| Data policy | `supabase/migrations/001_initial_schema.sql` | Tables, provisioning, grants and row visibility |

## Pattern Overview

Two npm workspaces with a single API deployment. Route handlers own database operations and provider orchestration. No task broker or worker lifecycle exists. Account authentication and diagnostic access to a customer Supabase project are separate trust boundaries.

## Layers

- Keep provider secrets inside the backend. Decrypt credentials only when required using `apps/api/src/lib/crypto.ts`.
- Treat `res.locals.supabase` as the user-scoped data client. RLS does not constrain `res.locals.admin`. Explicitly constrain every privileged query using authorized workspace and resource identifiers.
- Model database changes with forward migrations. Preserve historical diagnoses when changing finding storage.

## Data Flow

### Primary Request Path

1. `NewInvestigation` reads projects and posts question and optional project ID via `apps/web/src/pages/Pages.tsx`.
2. `apps/api/src/routes/investigations.ts` validates input, looks up the workspace OpenAI credential, counts recent starts and checks the optional project using a privileged client.
3. The handler inserts a running investigation, records usage, then reads six Vercel deployments and up to two failed builds, one hour of Supabase logs, and optional GitHub branch commits and checks.
4. It truncates the combined list to 50 entries, sends JSON to OpenAI chat completions and parses a JSON object. The provider, model and prompt live in the HTTP handler.
5. Independent writes store evidence, one diagnosis, completion status, usage and audit. The synchronous response carries evidence gaps that the database does not preserve.

### Investigation Review

- The list route returns up to 100 rows for the selected workspace, newest first.
- The detail route checks the parent with a workspace filter and fetches diagnosis and evidence under user RLS. The page reads once and does not poll.
- `apps/api/src/routes/dashboard.ts` reads recent investigations and aggregate counts concurrently.

## Key Abstractions

- An investigation owns many evidence rows and at most one diagnosis, enforced by the unique investigation ID in `diagnoses`.
- `investigations.status` supports queued, running, completed and failed. There is no lease, attempt counter or event history.
- MCP accepts a different credential from browser requests. Preserve separate authentication paths and apply workspace constraints to both.

## Entry Points

- Browser routes `/investigations/new` and `/investigations/:id` in `apps/web/src/main.tsx`.
- REST collection and item routes under `/api/v1/investigations`, mounted in `apps/api/src/server.ts`.
- Database policy and grants in `supabase/migrations/001_initial_schema.sql`, subscription removal in `supabase/migrations/002_remove_subscriptions.sql`.

## Architectural Constraints

- The direct authenticated INSERT grant on investigations can bypass an API-only admission policy. Revoke that path before dispatching queued work using paid workspace credentials.
- The project FK alone does not enforce matching workspace IDs. Validate ownership both at enqueue and on collection.
- Workspace-wide deployment history and a single Supabase project reference can include unrelated projects. Require an explicit project binding before sending evidence to an AI provider.
- A missing credential or inaccessible provider must remain distinguishable from healthy infrastructure.

## Anti-Patterns

### Synchronous work without a lease

Process death leaves running rows indefinitely. Use the existing PostgreSQL instance for atomic admission and leased claims via service-only functions, bounded retries, claim fencing and a separate worker process in the same API package. Commit status, findings, evidence and audit atomically. Test concurrent claims and crash recovery before enabling production workers.

### Trusting permissive model output

Malformed JSON falls back to raw text as a successful diagnosis. Even valid JSON has no enforced evidence references. Require a strict schema with bounded fields and valid observed IDs. Keep collection failures separate from confirmed evidence and prevent analysis without evidence. Redact user context, labels, URLs, excerpts and results. Never execute model output.

## Error Handling

Supabase returns errors as values. The investigation handler ignores several write errors and can report completion without a diagnosis. Distinguish absent records from database failures, propagate sanitized codes and test write rollback. Keep provider calls time bounded and avoid surfacing raw exceptions.

## Cross-Cutting Concerns

Test cross-workspace denial, token scopes, redaction, invalid model responses, retries and lost leases. Keep privileged writes outside browser code. Report provider smoke tests separately from contract tests using fixtures.
