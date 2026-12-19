# Database release and recovery

## Exercise an isolated database

Use Node 22 with the root lockfile. Run `npm ci` and `npm run test:db`. The harness in `supabase/tests/isolation.test.mjs` starts disposable PostgreSQL via PGlite, loads pgcrypto and applies all SQL files in lexical order. Synthetic roles model authenticated, anonymous and service callers. A minimal auth schema supplies a user table and identity lookup. The tests run without a connection string or real user data.

The suite checks grants under broad default privileges, workspace visibility, owner preservation, admin delegation, trigger provisioning, profile backfill, evidence and findings isolation, token limits and revocation, provider credential changes and queue worker leases. `supabase/tests/queue.sql` runs inside a transaction that the harness rolls back. Never execute that fixture against a shared database. The suite does not test GoTrue, PostgREST, real webhooks, concurrent network clients, or Supabase-specific extensions beyond pgcrypto.

## Preflight for an authorized release

1. Identify the target instance and inspect migration history. Back up data and schema. Verify a restoration in an isolated staging instance. Use a maintenance window for tables requiring validation and locking. Pause writes and workers before changing privileges.
2. Preserve `001_initial_schema.sql` and `002_remove_subscriptions.sql`. On a clean instance, apply them in order. Never replay 001 against existing tables. If a legacy subscriptions table exists, 002 removes it with cascading dependencies. Stop for owner review, export and impact analysis before applying that historical migration.
3. Before 003 check for old cross-tenant project references and duplicate GitHub installations. Both queries should return no rows. Resolve mismatches with tenant owners without merging accounts or deleting records automatically.

```sql
select i.id from public.investigations i join public.projects p on p.id=i.project_id
where i.workspace_id <> p.workspace_id;

select count(*) as assignments from public.integrations
where provider='github' and status='connected' and external_account_id is not null
group by external_account_id having count(*)>1;
```

4. Review prior integration records and credentials against their authoritative providers. Existing unverified claims are not upgraded to verified records by a schema change. Rotate suspected compromised keys and revoke stale API tokens. Inspect workspaces with more than ten active tokens. The new cap prevents additional issuance and does not revoke old tokens.
5. Apply only outstanding files in order as migration owner. Keep each file atomic, wrapping 004 and 005 in an individual transaction if the migration runner does not already do so. Record versions and results. Abort on errors.

| File | Dependencies and behavior |
|---|---|
| `003_workspace_security.sql` | Backfills profiles. New auth inserts create an owner and workspace. Existing users without a workspace can create one explicitly. Server-only project and integration writes require the matching API release. GitHub installations are unique among active assignments. |
| `004_investigation_queue.sql` | Adds project provider bindings, durable jobs, event history, findings and worker operations. Legacy investigations with no kind are excluded from worker dispatch. |
| `005_mcp_quota.sql` | Checks live token state and records up to 60 accepted MCP requests per workspace over a rolling minute. |
| `006_provider_credentials.sql` | Adds a service-only atomic save or disconnect operation, audit events and failure notifications. |

6. Wait for the PostgREST schema cache refresh. Start matching API and worker versions. Verify registration, sign-in and project changes with synthetic staging identities, deny cross-workspace reads, inspect a completed job and confirm rejected revoked-token access. Verify legacy data remains readable. Resume traffic only after these checks.

## Recovery

Roll back the current transaction on failure. Keep writes paused while investigating. Do not expose previous direct-write grants or disable RLS to restore compatibility. Prefer a corrective forward migration if any new data exists. If a restore is unavoidable, recover the last verified backup to a separate instance, reconcile newer writes, audit records and revocations, then switch to a matching application version after tenant isolation checks. Invalidate restored tokens that were revoked after the backup. Prevent replay of queued paid jobs. Preserve the original instance and evidence through verification.
