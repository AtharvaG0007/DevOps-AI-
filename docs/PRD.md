# DevOps AI product requirements

An engineer starts with the failed deployment or a question about a repository. They should be able to reproduce the reasoning behind the result without trusting a model to describe its own sources.

## User journeys and acceptance gates

1. A new user verifies their email, signs in, recovers a forgotten password and returns to their personal workspace. They can edit their profile, create another workspace and switch without seeing a previous tenant's data. A missing environment setting must give an actionable message.
2. Owners manage roles and workspace configuration. Admins manage projects and authorized connections. Members read shared diagnostics and start investigations. No role can select another tenant by changing a URL, request header or project ID.
3. The dashboard distinguishes empty, unavailable and failed data. Counts, history, activity, notifications and health come from stored records. Open a project, choose an authorized repository and associated Vercel and Supabase projects, rename or archive it, and retain history.
4. Owners or admins verify connections before treating them as available. Disconnect must stop future reads. An expired provider grant must surface a reconnection path. GitHub access is read only.
5. Select deployment, build, runtime, repository, configuration or database connectivity and add context. A request returns a durable investigation ID. Reloading after a worker restart must preserve progress. Each result separates evidence from hypotheses, confidence, limitations and proposed actions. No autonomous command execution. Users can give feedback or resolve the issue.
6. Issue a scoped MCP token, use it from an allowed client and revoke it. The next request must fail. Raw secrets must never reappear in a listing.
7. Review both keyboard and mobile navigation, meaningful empty states and source-to-finding links. Graphite backgrounds and restrained lime actions follow the approved design direction.

## Release decision

Each journey requires a disposable account and authorized staging services where applicable. Synthetic provider fixtures establish contract behavior only. See .planning/REQUIREMENTS.md for phase identifiers and .planning/STATE.md for current limits.
