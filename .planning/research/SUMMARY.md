# Baseline research and corrective decisions

The seven reports under ../codebase capture the initial commit. Authentication reproduced an unconfigured server failure and two blank routes. Avoid creating accounts or assigning workspaces as a sign-in workaround. The fix must keep real token validation and report missing configuration. A provider rejection still requires checking the selected project, confirmation and account with a disposable identity.

The migration audit identified bypasses through broad table grants and independent workspace/project references. Constrain direct writes, keep RLS and use explicit membership verification. PostgREST needs an explicit composite relationship hint for project activity after the forward migration. Exercise isolated SQL in addition to mocked HTTP.

The original synchronous investigation could lose work on process exit. PostgreSQL already owns the investigation lifecycle, so use atomic claims and a completion fence in that database. Verify evidence IDs in TypeScript and SQL. Provider output and log text remain untrusted. A schema cannot guarantee a true diagnosis.

Local development tooling targets Node 24. Keep app CI on its existing Node 22 runtime. The hosted provider matrix, worker concurrency and backup rehearsal are open acceptance gates.
