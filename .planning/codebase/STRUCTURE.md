# Codebase Structure

**Analysis Date:** 2026-12-18. Baseline commit `3ce78c3`.

## Directory layout

```
apps/
  api/                    Express and MCP service
    src/
      lib/                Provider, cryptography and database clients
      middleware/         Authentication and workspace selection
      routes/             Dashboard, projects, investigations, integrations
      server.ts           Express entry point
  web/                    Vite single-page application
    index.html            Browser entry point
    src/
      lib/                Redaction and browser Supabase factory
      pages/              Route components
      services/           REST transport
      styles/             Global CSS
      main.tsx            React root and router
    tests/                Vitest
supabase/migrations/      Ordered SQL migrations
docs/                     Architecture, business, onboarding, security and deployment
.github/workflows/        CI
```

## Directory purposes and key file locations

- Root `package.json` orchestrates the two npm workspaces. The declared `packages/*` glob has no package at baseline. Keep dependencies in the consuming workspace and the lockfile at the root.
- `apps/web/src/main.tsx` mounts BrowserRouter, public routes and the protected outlet. `apps/web/src/pages/Pages.tsx` contains the pages, layout helpers and installation click handler. `apps/web/src/styles/globals.css` includes unused selectors, so check actual DOM before changing class rules.
- `apps/web/src/services/api.ts` constructs session-bearing requests. `apps/web/src/lib/supabase/client.ts` reads Vite variables. Vite sees the web workspace environment when started with npm. The example files are separate in each workspace.
- `apps/api/src/server.ts` mounts CORS, rate limits, versioned routes, the GitHub callback and MCP. `apps/api/src/middleware/auth.ts` populates request-local state. User and privileged Supabase clients are built in `apps/api/src/lib/supabase.ts`.
- `apps/api/src/lib/integrations.ts` calls providers. `apps/api/src/lib/crypto.ts` handles encryption and token hashing. See `apps/api/src/lib/crypto.test.ts` and `apps/web/tests/redaction.test.ts` for test entry points.
- `supabase/migrations/001_initial_schema.sql` establishes the schema. `002_remove_subscriptions.sql` follows it. Keep applied history immutable.

## Naming conventions and where to add new code

Add route components in `apps/web/src/pages` using PascalCase exports. Register paths in `main.tsx` and use the existing transport. Put reusable pure helpers under `lib` and their frontend tests under `apps/web/tests`. Route resources have lowercase plural names, for example `apps/api/src/routes/projects.ts`. Register new routers under the API version prefix, behind the authorization middleware. Keep service credentials in API code. Include new API tests in its package test command, which only runs one file at baseline. Append migrations with the next numeric prefix and document rollback before application.

## Special directories

Workspace `dist/` and `node_modules/` are generated and ignored. Never add local environment files to source control. `.planning/` holds GSD artifacts, `.codex/` contains project-local GSD tooling, and `.agents/skills/unslop/` contains the upstream design skill. These are independent of the two runtime workspaces.
