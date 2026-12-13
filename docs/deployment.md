# Deployment guide

## Vercel deployment

1. Push the repository to GitHub and import it into Vercel.
2. Set the Vercel project's Root Directory to `apps/web`.
3. Use `npm install` as the install command. npm workspaces will resolve the root workspace manifest.
4. Use `npm run build` as the build command. The command runs from the Next.js app workspace.
5. Use Node.js 22 for the build runtime.
6. Add all required environment variables listed below. Keep the Supabase service-role key, GitHub private key and encryption key server-only.
7. Deploy to a Preview environment first and complete the smoke tests before promoting to Production.

If Vercel does not resolve the workspace root automatically, configure the install command as `cd ../.. && npm install` and build command as `npm run build` from the `apps/web` project root. Verify the build log and actual working directory rather than assuming this fallback is needed.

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
