# Project State

## Current Position
Phase: 13 of 13 (operations)
Plan: 1 of 1
Status: Local implementation verified. Staging acceptance outstanding.

## Resume

Read the phase verification records alongside docs/deployment.md. Local criteria passed for phases 1, 2, 3, 5, 9, 10, 11 and 12. Outstanding acceptance work spans phases 4, 6, 7, 8 and 13. Begin with two disposable Supabase users, confirm email flows, the project relationship on the dashboard and workspace denial, then verify real provider access, investigate a known failure and rehearse a worker crash and database recovery. Use a test MCP token through the intended ingress. No production data is required.

## Decisions

Keep the existing Vite SPA and Express API. Use a supervised PostgreSQL-backed worker, per-workspace authorization and encrypted credentials. No new external queue service. User approved the graphite review direction and a direct commit and push to main. No deployment or hosted migration authorized. Check CI independently of the local runner.
