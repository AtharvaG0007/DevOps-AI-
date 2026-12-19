# Provider verification

The baseline allowed raw logs and unbounded network waits. The adapters now restrict hosts, reject redirects, apply deadlines, validate response shapes, select fields and redact diagnostic secrets. Settings probes credentials and uses the migration 006 RPC for atomic saves. Members can discover Vercel projects, read filtered deployment details and see only the selected Supabase project.

All four fixture tests in apps/api/src/lib/integrations.test.ts passed. They cover project filtering, upstream rejection, invalid paths, malformed data, discovery metadata and log redaction. Live credentials, upstream contracts and hosted OAuth still require staging. See docs/integrations.md.
