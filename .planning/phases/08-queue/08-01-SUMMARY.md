---
phase: 08-queue
plan: 01
---
# Durable investigations

The baseline handler performed all work synchronously. Migration 004 uses the existing PostgreSQL database for serialized admission, SKIP LOCKED claims, expiring leases and transactional result writes. The worker runs separately from the HTTP server. See docs/investigation-worker.md for operating requirements and rollout.

Verified using supabase/tests/queue.sql in PGlite with disposable Auth roles. Duplicate serial claims, expired claims, stale writes, retry exhaustion, foreign membership denial, invalid reference rollback and atomic success passed. This test uses one connection. Concurrent PostgreSQL sessions, actual process failure during a paid request and staging PostgREST remain release gates. Live deployment remains outside the approved scope.
