# Investigation worker

## Provisioning

Apply migrations 001–004 in order on a disposable Supabase project, then apply remaining forward migrations. Roll out the API, SPA and worker together. The existing PostgreSQL DB stores queue state. There is no Redis dependency. Run a long-lived Node 22 worker alongside Express with a separate process supervisor and restart policy. It needs outbound HTTPS to the Supabase project, api.openai.com and whichever of api.github.com, api.vercel.com and api.supabase.com support connected projects. It needs no inbound port.

Use the API secret store for SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and the same 32-byte base64 CREDENTIAL_ENCRYPTION_KEY as the API. GitHub collection also needs GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY. Never expose these secrets to Vite. Set a workspace OpenAI credential in Settings. Bind repository, Vercel project ID or Supabase project reference on the project. The reference must match the connected Supabase integration. No evidence means no model call.

From the repository root run `npm run worker -w apps/api` in development. After `npm run build`, production uses `npm run start:worker -w apps/api`. Each process handles one investigation at a time. SIGTERM and SIGINT drain the current job. Allow at least five minutes for graceful shutdown.

## Request and review

Use a signed-in bearer and X-Workspace-Id. POST /api/v1/investigations requires projectId (UUID), kind (deployment, build, runtime, repository, configuration or database), and question (8–2000 characters). The response is HTTP 202 with id and status. The workspace limit is five requests admitted per minute. GET the same collection with optional projectId, status, limit (1–100) and offset filters. Poll GET /api/v1/investigations/{id} every four seconds until completed or failed. Existing diagnoses remain visible. PATCH the same URL with feedback (1–1000 characters) or resolved (boolean) to update shared workspace review on completed investigations.

The worker sends the redacted question and bounded evidence to OpenAI. Treat all diagnostic evidence as sensitive. Confirm customer consent before connecting external providers. Automated redaction is best effort. Model output is an interpretation requiring human review. Strict schema and reference checks cannot prove the accuracy of the prose. The worker never executes proposed actions.

## Recovery

Monitor queue depth, age of oldest queued job, expired leases and failure rates. Exclude historical rows with null kind. Query only status metadata for operations.

```sql
select status, count(*), min(created_at) as oldest,
       count(*) filter (where lease_until < now()) as expired
from public.investigations
where kind is not null and status in ('queued','running')
group by status;
```

If queued age grows, check worker health, Supabase access and migration status. Restart after correcting configuration. A fresh claim token and five-minute lease protect terminal writes. Crashed workers are reclaimed on the next poll after expiry, up to three attempts. Retries may incur repeated provider charges if a process fails after model dispatch. Provider validation errors are terminal. Repair connections before submitting another request.

To back out, disable new submissions, drain or stop workers, restore compatible API and browser builds, and retain the additive schema. Never drop the queue or weaken RLS. Record unprocessed IDs for a subsequent forward fix. Older clients require the synchronous API and cannot interpret queued responses. Verify backup restore procedures before any live changes.
