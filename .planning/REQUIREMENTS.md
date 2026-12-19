# Requirements

- [x] **DEV-01** Install GSD and Unslop and map the existing checkout. Compare skill hashes and Codex discovery paths, verify seven map files.
- [x] **DEV-02** Define tenant boundaries, evidence model and rollout. Review PRD and TRD against original acceptance gates.
- [x] **DEV-03** Separate configuration outages from auth errors, add request IDs, safe errors and headers. Probe malformed JSON, CORS, missing bearer and missing Supabase configuration.
- [ ] **DEV-04** Restore login and recovery, validate selected membership, provision profiles and roles under RLS. Exercise isolated SQL as two users and verify denial plus email flow on staging.
- [x] **DEV-05** Load counts without silent zeros and support project creation, editing, archive and history. Check API query isolation, validation, pagination and failure handling.
- [ ] **DEV-06** Verify GitHub installation ownership before authorizing repository access. Reject stale or mismatched state and verify restricted repositories with test installation.
- [ ] **DEV-07** Discover Vercel and Supabase projects with server-side credentials. Test failed provider calls and match selected project to authorized evidence.
- [ ] **DEV-08** Claim durable jobs with leases and record progress. Test concurrent claims, expiry, retried work and terminal states.
- [x] **DEV-09** Validate BYOK output against collected evidence and persist findings. Reject missing evidence, hallucinated references and malformed output.
- [x] **DEV-10** Protect tools by origin, token scope, expiry and rate limits. Test denied origins, revoked tokens and tenant scoped tool reads.
- [x] **DEV-11** Apply approved Unslop graphite direction and evidence gutter. Render narrow and wide screens and check keyboard navigation.
- [x] **DEV-12** Exercise production build, API, RLS and integration boundaries in CI. Require passing tests, audit and browser workflows using test identities.
- [ ] **DEV-13** Document startup, telemetry, upgrade and recovery. Rehearse deployment and rollback on disposable staging before release.
