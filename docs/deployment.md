# Deployment guide

## Vercel deployment

1. Push the repository to GitHub.
2. Import `AtharvaG0007/DevOps-AI-` into Vercel.
3. Set the project Root Directory to `apps/web`.
4. Ensure Vercel installs dependencies from the monorepo root. If the dashboard asks for an install command, use `cd .. && npm install` only if the platform does not already install from the repository root; verify the resulting workspace paths.
5. Build command: `cd ../.. && npm run build` when the Vercel root is `apps/web`, or leave the default monorepo build command if Vercel detects the root package. Validate the actual build log; do not assume the command is correct.
6. Add all required environment variables from the root `.env.example` to the Vercel project. Use server-only variables for service role keys, GitHub private keys and the encryption key.
7. Deploy to a preview environment first.

For a monorepo, the simplest predictable setup is usually to keep the Vercel project root at the repository root and set the framework to Next.js, with the build command `npm run build`. If you choose this approach, configure the Next.js application directory as `apps/web` through the Vercel project settings and verify that the Next.js build is detected correctly.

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
