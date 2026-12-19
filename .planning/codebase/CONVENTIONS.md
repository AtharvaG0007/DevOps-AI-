# Coding Conventions

**Analysis Date:** 2026-12-18. Baseline commit `3ce78c3`.

## Naming patterns

Use named PascalCase components such as `NewInvestigation` in `apps/web/src/pages/Pages.tsx`. Use lower camelCase for functions such as `createSupabaseBrowserClient`, `adminClient` and `adminRole`. The existing UI includes one-letter hook setters and broad `any` types. Prefer descriptive setter names and typed response contracts as touched code is extracted. Database fields such as `workspace_id` retain snake case.

## Code style

Both workspace tsconfigs enforce strict TypeScript and target ES2022. Source uses double quotes and semicolons. Several whole components and handlers are compressed onto single lines. Use readable blocks for new code. No formatter is configured at baseline. The two flat `eslint.config.mjs` files parse TypeScript and only enforce unreachable code and constant conditions. Run `npm run typecheck` separately.

## Import organization

Start with package imports, followed by relative modules. Use type-only imports for Express and React types. The API uses NodeNext resolution and requires emitted suffixes, e.g. `import { userClient } from "../lib/supabase.js";` in `apps/api/src/middleware/auth.ts`. The browser uses bundler resolution without suffixes. No path aliases are configured.

## Error handling and logging

`apps/web/src/services/api.ts` throws on non-2xx responses. Callers must handle rejected promises and display recoverable states. Use server-supplied error messages only when sanitized. Baseline login and protected routes fail during Supabase initialization if the two Vite settings are missing. Catch configuration failures before mounting session effects.

API middleware responds with `{error: string}` on expected denials and forwards unexpected exceptions via `next(error)`. Check Supabase's returned `error` separately from exceptions. Use request-scoped identifiers for diagnostics. Baseline startup uses console logging. Avoid exposing provider payloads, token values, request headers and environment values in logs.

## Comments

No established TSDoc convention. Explain decisions such as when service-role reads are authorized, provider constraints and why a migration must run in a particular order. Leave straightforward accessors self-describing.

## Function and module design

- Export named router objects from `apps/api/src/routes`. Handle authentication, membership and elevated roles in order. Read the server-established workspace from `res.locals.member`. A browser-selected workspace alone cannot authorize access.
- Keep provider I/O and security-sensitive transformations under API `src/lib`. Validate external inputs before persisting them.
- Existing browser code passes relative paths to `api<T>(path, init)` and uses React state and effects. Unsubscribe on unmount, avoid stale state on workspace switches, and account for StrictMode effect replay. There are no shared barrel modules.
- Preserve the dark and lime brand. Follow the installed `.agents/skills/unslop/SKILL.md` for design changes, including a rendered audit and approval before visual edits. Prefer semantic markup, visible keyboard focus and one consistent Lucide treatment.

## Unslop audit before application changes

Applied Damir Sokolovsky's Unslop skill from `.agents/skills/unslop` (CC BY 4.0). Reviewed the skill, signs, tokens, visual guidance and reference images. Chromium at 1280 × 800 rendered the following baseline.

- Home gives the same lime accent to an eyebrow, second headline, preview label and primary action.
- The generic headline wraps to four bold lines. The small print below the button is 11px.
- The investigation preview suggests an environment variable check without explaining what evidence supports it.
- Page markup in `apps/web/src/pages/Pages.tsx` repeats inline styles. The hero and panel use 50px gaps and 18px padding.
- `apps/web/src/styles/globals.css` contains an auth radial wash, a 10px uppercase tracked label and no consistent keyboard focus for controls outside auth.
- The login route defaults to creating an account even when reached via “Sign in”.
- Both login and dashboard render blank with unset public Supabase configuration. Uncaught exceptions identify the missing Vite settings. These checks establish a configuration failure, and cannot reproduce the reported remote invalid credentials response.

### Approved direction

- **Product** Help engineers explain failed deployments with authorized evidence.
- **Character** Quiet, precise, investigative.
- **World** Graphite code review screens. Reserve the existing lime for the primary action.
- **Moments** A labeled example tracing sources to findings. Actual status text in investigation rows.
- **Signature** A thin gutter line joining sources to their findings.

Use HTML and CSS for the example, with no generated imagery or fabricated live telemetry. Check spacing, color, icons, copy, typography, layout, details, visuals and motion in that order.
