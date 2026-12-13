# DevOps AI

**AI-powered developer operations for teams that ship software.**

DevOps AI connects source control, deployment platforms, observability data and customer-selected AI providers to investigate software delivery and production issues with evidence.

## Product direction

- Connect GitHub repositories and inspect commits/check runs.
- Connect Vercel projects and inspect deployments.
- Connect Supabase projects and retrieve scoped diagnostics.
- Run evidence-based investigations with a customer-selected AI provider.
- Expose workspace-scoped tools through an authenticated MCP endpoint.
- Recommend fixes; require explicit approval before any write action.

## Current implementation status

This repository is being built in stages. An integration is not considered production-ready until its authentication, tenant isolation, failure handling and tests are complete.

## Planned stack

- Next.js App Router + TypeScript
- Supabase Auth + PostgreSQL + Row Level Security
- GitHub App installation authentication
- Vercel REST API
- Supabase Management API
- Model-provider adapters (BYOK)
- MCP TypeScript SDK with Streamable HTTP
- Subscription and metered-usage foundations

## Security principles

- Never expose provider keys, GitHub private keys or service-role credentials to the browser.
- Encrypt customer integration credentials at rest.
- Enforce workspace ownership on every server-side operation.
- Start with read-only integrations.
- Treat repository content, logs and tool output as untrusted data.
- Require human approval for changes to customer infrastructure or source code.

## Development

The application scaffold and setup instructions will be added in subsequent commits. Do not deploy this repository as a production service until the security and deployment checklist is complete.
