# Technical requirements and decisions

## Trust boundaries

React Router and Vite own session UX. Only the public Supabase URL and publishable/anon key belong in browser configuration. Express validates the bearer with Supabase Auth and resolves the selected membership before scoped handlers. Check membership against the authenticated user even when a service client is needed. Restrict direct PostgREST writes through grants and RLS. Test forged IDs at both layers.

## Durable investigations

Use the existing PostgreSQL database for job ownership. Claim work atomically with a bounded lease, guard completion against stale workers and reclaim abandoned work. Do not require Redis or another public API. Keep a separate worker process in the API package. Fail closed when evidence cannot be authorized. Normalize and redact before crossing the model boundary, require schema validation and check cited IDs against the current investigation. Keep historical diagnoses readable during transition.

## Provider and API contracts

Version REST under /api/v1. Use bounded pagination, schema validation, explicit status codes, request IDs and origin allowlists. Pin provider hosts, encode path components and avoid forwarding credentials on redirects. Verify OAuth state and installation access independently. Encrypt BYOK data with AES-256-GCM and keep keys separate from database backups. Store only hashes of high entropy MCP tokens. Enforce workspace quotas and expiration before tool dispatch.

## Verification

Run Node 22 application CI and Node 24 GSD tooling separately. Validate fresh and upgraded schema on disposable PostgreSQL, compare two authenticated users, then run real Supabase Auth, PostgREST, GitHub App, Vercel, Supabase Management, model and MCP smoke tests against staging. Record blockers independently from failures. Protect migration history and back up before rollout.
