# Technology Stack

Scope — repository baseline `3ce78c3`. Resolve package versions from `package-lock.json` using npm ci.

## Languages

- Strict TypeScript 5.9.3 in both npm workspaces. API and browser target ES2022.
- SQL and PL/pgSQL in `supabase/migrations/` depend on Supabase Auth.
- CSS lives in `apps/web/src/styles/globals.css` alongside component-level inline styles.

## Runtime

- `package.json` declares Node >=20.19.0. This admits unsupported versions. The locked Supabase JS 2.120.1 requires Node >=22, Vite 7.3.8 requires 22.12+ on Node 22 and Vitest 5.1.2 accepts ^22.12, ^24 or >=26.
- Use a current Node 22 LTS patch for `.nvmrc` and CI parity. Use Node 24+ for GSD Core 1.25.0.
- The root is private. It declares apps/* and packages/*, with two actual workspaces. All three manifests declare 0.1.0.
- The root concurrently dependency boots both dev servers and stops the other when one exits.
- Run the root npm scripts for typecheck, lint, test and build. Each runs web then API and short-circuits on failure.

## Frameworks

### Browser

- `apps/web/package.json` uses React and React DOM 19, React Router DOM 7 and Lucide React for icons.
- `apps/web/tsconfig.json` uses ESNext, Bundler resolution, react-jsx and no emit. Tests participate in type checking.
- `apps/web/vite.config.ts` configures Vite with the React plugin. Build runs tsc then Vite. Dev binds all interfaces.
- Vitest discovers tests through its CLI. ESLint 9 and typescript-eslint 8 run on src.

### API

- `apps/api/package.json` uses Express 5.3.0, CORS, cookie-parser, express-rate-limit, dotenv and Zod 4.
- `apps/api/tsconfig.json` builds NodeNext ESM from src to dist. Use .js import suffixes. The include pattern also compiles tests under src.
- tsx watch runs `apps/api/src/server.ts`. Production starts dist/server.js. The baseline test script runs only src/lib/crypto.test.ts with tsx and node:test.
- ESLint 9 and typescript-eslint 8 run on src. Both workspaces install type definitions locally.

## Key Dependencies

- Supabase JS provides browser auth plus server auth and PostgREST queries. No ORM or raw PostgreSQL client in the application.
- jose signs GitHub App JWTs. Node crypto provides AES-GCM and token digests.
- MCP server 2.6.0 and the MCP Node adapter load dynamically in `apps/api/src/server.ts`.
- Provider HTTP calls use native fetch. No separate OpenAI, GitHub, Vercel or Supabase Management SDK.
- No queue broker, worker package or tracing client in the baseline manifests.

## Configuration

- Use workspace-specific templates `apps/web/.env.example` and `apps/api/.env.example`. Browser variables are embedded at build time.
- Start from the correct workspace so dotenv resolves its file. The repository root template alone cannot configure both processes.
- Keep service credentials in the API only. See `INTEGRATIONS.md` for trust boundaries.
- The installed Unslop skill at `.agents/skills/unslop/SKILL.md` governs visual audit and direction approval. It adds no runtime dependency.

## Platform Requirements

- Serve the browser build as a static SPA with fallback to index.html for nested routes.
- Use a long-lived Node process for Express and configure browser/API origins together. Local defaults are ports 5173 and 5000.
- Provide PostgreSQL with Supabase Auth, authenticated and service roles, and the migrations in order.
- CI in `.github/workflows/ci.yml` checks source and builds. Treat remote deployment and provider access as independent verification steps.
