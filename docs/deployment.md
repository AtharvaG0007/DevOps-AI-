# Deployment guide

## Cloudflare Workers deployment

This repository is an npm/Bun workspace. The Next.js application lives in `apps/web`. Deploy it as a Cloudflare Worker through the OpenNext adapter; do not run bare `wrangler deploy` from the repository root.

Cloudflare Workers Builds settings:

- **Root directory:** repository root (leave workspace discovery enabled).
- **Build command:** `cd apps/web && npx opennextjs-cloudflare build`
- **Deploy command:** `cd apps/web && npx opennextjs-cloudflare deploy`
- **Build environment:** Node.js 22 or newer supported by the installed Next.js / adapter versions; the supplied build log already uses Node.js 24.
- **Production branch:** `main`.

The adapter build runs the Next.js build and transforms it into the Worker bundle. The deploy command publishes the generated `.open-next/worker.js` using the app's `apps/web/wrangler.jsonc` configuration.

Do not use `npm run build` followed by `npx wrangler deploy`: plain `next build` does not create the Cloudflare Worker bundle, and bare Wrangler from the monorepo root triggers workspace application detection.

For local verification from the repository root:

```bash
cd apps/web
npm run cf:build
npm run preview
```

For local deployment after setting Cloudflare authentication:

```bash
cd apps/web
npm run deploy
```

Set the required secrets and variables in Cloudflare Workers > Settings > Variables and Secrets. Keep private keys, service-role keys, provider tokens and the credential encryption key as encrypted secrets. Add public Supabase URL / publishable key as variables where required.

## Required environment variables

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only)
- `GITHUB_APP_ID`
- `GITHUB_APP_SLUG`
- `GITHUB_APP_PRIVATE_KEY` (server-only)
- `CREDENTIALS_ENCRYPTION_KEY` (server-only, base64-encoded 32 bytes)

## Supabase Auth URLs

Configure the production site URL and allow-list the deployed callback URL:

`https://YOUR_DOMAIN/auth/confirm`

Keep the local development callback URL available only for development.

## GitHub App URLs

Set the GitHub App Homepage URL to the deployed site and Setup URL to:

`https://YOUR_DOMAIN/api/github/callback`

Install the app only on selected repositories.

## Production smoke tests

- Sign in using an email magic link.
- Verify a workspace and free subscription are created.
- Connect a test GitHub installation.
- Confirm only authorised repositories are listed.
- Add one test repository as a project.
- Save and verify an OpenAI API key.
- Save a Vercel token and confirm deployment retrieval.
- Save a Supabase PAT and project reference and confirm log retrieval.
- Run an investigation on a known test failure.
- Create an MCP token, call the endpoint and revoke the token.
- Confirm an expired/revoked token is rejected.
- Test two users in separate workspaces and verify cross-tenant reads fail.

Do not enable production remediation or accept payments until the relevant tests and operational controls are complete.
