# API contract

Prefix all paths with `/api/v1`. Use JSON. Authenticated browser requests carry a Supabase access token in Authorization as a Bearer value. X-Workspace-Id selects an existing membership. Without it, scoped requests use the oldest membership with workspace ID as the tie breaker. The API checks the caller's identity independently. Never send a service-role key from a browser.

| Method | Path | Input and result |
| --- | --- | --- |
| GET | /health, /ready | Public liveness, then API configuration and database access. Readiness returns 503 when unavailable. |
| GET | /workspaces | User, profile and memberships independent of selected workspace |
| POST, PATCH | /workspaces | Create or rename with name of 1–80 characters. Rename requires owner or admin. |
| PATCH | /workspaces/profile | Update the current user's display_name |
| GET, POST | /workspaces/members | Read 50 members per page starting at page=1. Assign existing user_id and role of admin or member, subject to role checks. |
| DELETE | /workspaces/members/:id | Remove a permitted membership by user UUID |
| GET | /dashboard | Workspace totals, latest investigations, notifications, recent activity and project health. Use /integrations/health for current availability. |
| GET | /projects | Optional archived=true for archived records. Default limit 50, max 100. Zero-based offset. Returns projects and total. |
| POST | /projects | Supply name or repositoryFullName in owner/repository form. Returns project, with 201 on creation. |
| GET | /projects/:id | Project and paginated investigation history |
| PATCH | /projects/:id | Update name, archived flag, authorized repositoryFullName, vercelProjectId or supabaseProjectRef. Use null to clear provider IDs. |
| POST, GET | /investigations | Queue a project question with a kind or list by projectId and status |
| GET, PATCH | /investigations/:id | Read progress and evidence or submit feedback and resolved status |
| POST | /mcp | Stateless JSON-RPC with a dedicated workspace token. Send Accept for application/json and text/event-stream. The SDK handles other transport methods. |

Project mutations require an administrator or owner. See [integrations](integrations.md) for GitHub, Vercel, Supabase, settings and MCP token endpoints, and [investigations](investigation-worker.md) for polling.

For REST errors read the error field and save the X-Request-Id header for support. A 401 requires renewed credentials, 403 signals access denial, 404 can conceal inaccessible records, 409 indicates a conflict, 429 requires backoff and 503 indicates unavailable configuration or dependency. Avoid retrying non-idempotent POST requests automatically. Browser rate limiting defaults to 120 requests per minute per API process and source IP. MCP also checks a durable 60 per minute per workspace.
