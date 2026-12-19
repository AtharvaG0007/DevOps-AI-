# Testing Patterns

Baseline at `3ce78c3`, audited 2026-12-18.

## Test framework and organization

Use `npm test` from the root. The two npm workspaces run sequentially.

- `apps/web/package.json` invokes Vitest 5 via `vitest run`. Put browser-independent TypeScript tests in `apps/web/tests/*.test.ts`. Use describe, it and expect. See `apps/web/tests/redaction.test.ts`.
- `apps/api/package.json` names `apps/api/src/lib/crypto.test.ts` explicitly with tsx and Node's test runner. Additional files need inclusion in the command. Use node:test and node:assert/strict with ESM imports and .js specifiers.
- `.github/workflows/ci.yml` uses Node 22, npm ci, audit at high severity, type checking, tests, lint and both production builds. There is no minimum coverage target.

## Fixtures, mocking and coverage

Use synthetic credentials only. The API tests set an in-process 32-byte fixture key, round trip ciphertext and mutate its bytes to assert authentication failure. The second test checks hash stability and inequality with plaintext. The web suite constructs synthetic tokens and checks replacement, absence of original secrets and excerpt length. These five unit tests use no network or mock service.

Baseline has no authenticated browser suite, API integration tests, migration job or cross-tenant regression test. Exercise PostgreSQL constraints and policies under distinct identities and never rely on service-role reads to establish user isolation. Provider clients require separate contract tests and explicitly authorized staging checks.

## Migration and RLS audit

Applied `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_remove_subscriptions.sql` in a disposable PGlite 0.6.3 PostgreSQL instance with pgcrypto and synthetic Supabase roles, auth.users and auth.uid(). Two users yielded one visible workspace and one own membership under the first authenticated identity. Credential SELECT was denied by grants. This checks SQL behavior only, excluding GoTrue and PostgREST.

- 001 protects eleven public tables with RLS and creates an owner membership after an auth insert. Existing identities predating that trigger need explicit repair. The default slug embeds email-derived text.
- 001 allows authenticated administrators to write integration metadata and API token records directly. This bypasses server verification. Both grants were present in the isolated run. Credential rows are separately restricted.
- Investigation inserts check identity and workspace membership, but the independent project foreign key does not guarantee tenant alignment. Dashboard count errors in `apps/api/src/routes/dashboard.ts` are indistinguishable from empty results.
- 002 drops legacy subscriptions with CASCADE. Review dependencies and back up any existing legacy table before applying to an older deployment. Never rerun historical migrations against a populated database.
- 001 grants service-role access on existing tables only. Forward migrations must assign grants and RLS explicitly. Exercise workspace isolation, role escalation denial, project relation integrity and service-only permissions on fresh and upgraded fixtures.
