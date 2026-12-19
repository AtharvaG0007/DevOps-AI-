---
phase: 04-identity
plan: 01
subsystem: api
tags: [supabase, auth, workspace]
requires: [03-foundation]
provides: [workspace-selection, member-management, profile-editing]
affects: [dashboard, projects, integrations]
---

# Identity API execution

The sign-in service remains Supabase Auth. The API verifies bearer credentials with getUser before using a caller-scoped client. Missing Supabase settings now produce a sanitized 503. No bearer still returns 401. A valid request uses X-Workspace-Id only after checking the user's membership. Older callers without the header default to the first membership by creation time and UUID. An administrator client is constructed lazily for privileged operations.

GET and POST /api/v1/workspaces support discovery and creation even without membership. PATCH /api/v1/workspaces renames the selected workspace. PATCH /api/v1/workspaces/profile edits the caller's display name. GET and POST /api/v1/workspaces/members and DELETE /api/v1/workspaces/members/:id support paginated member reads and role-checked changes. Apply migration 003 before enabling these routes. The dashboard also requires migration 003. Projects with provider bindings require 004.

## Verification

From apps/api, running tsx --test src/lib/auth.test.ts src/lib/projects.test.ts passed 12 reported tests including two parent tests. Express and the Supabase SDK are real. An isolated loopback fixture represents upstream Auth and PostgREST. Verified missing configuration, missing or rejected bearer, malformed and unauthorized workspace selection, restricted role mutations, workspace creation, dashboard response and query failures, scoped project reads, creation, history, pagination, archive, restore, rejected foreign writes and unverified repository denial. TypeScript no-emit and targeted ESLint passed.

## Remaining gates

HTTP fixtures cannot verify live email delivery, account credentials, issued sessions, PostgREST schema cache or RLS. Verify those separately in an isolated migrated Supabase project. The reported invalid_credentials response has not been independently reproduced. Live deployment remains outside the approved scope.
