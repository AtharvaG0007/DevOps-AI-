# Customer onboarding checklist

1. Create a workspace account using the email magic link.
2. Open Workspace Settings.
3. Add an OpenAI API key for BYOK investigations.
4. Install the DevOps AI GitHub App only on the repositories you want to inspect.
5. Add selected repositories as workspace projects.
6. Optionally add a least-privilege Vercel access token.
7. Optionally add a scoped Supabase Management API token and project reference with analytics log read access.
8. Run a test investigation on a non-production or low-risk incident first.
9. Review the collected evidence and diagnosis before acting.

## Customer data handling

- Do not paste production database passwords, service-role keys or environment variable dumps into investigation prompts.
- Use read-only provider permissions.
- Disconnect integrations and revoke tokens when access is no longer needed.
- Customer AI provider usage is billed by the AI provider, not by DevOps AI.

## First pilot success criteria

- At least one real incident investigated end-to-end.
- Evidence links to the correct project and deployment.
- The diagnosis separates facts from hypotheses.
- A developer confirms whether the recommendation was useful.
- The customer agrees to repeat the workflow and discusses a paid plan.
