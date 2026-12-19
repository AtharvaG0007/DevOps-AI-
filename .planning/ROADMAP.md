# Roadmap

Checks indicate verified local plan criteria. Open boxes require additional evidence. See each verification record before release.

## Phases
- [x] **Phase 1: tooling** — Install GSD and Unslop and map the existing checkout
- [x] **Phase 2: architecture** — Define tenant boundaries, evidence model and rollout
- [x] **Phase 3: foundation** — Separate configuration outages from auth errors, add request IDs, safe errors and headers
- [ ] **Phase 4: identity** — Restore login and recovery, validate selected membership, provision profiles and roles under RLS
- [x] **Phase 5: projects** — Load counts without silent zeros and support project creation, editing, archive and history
- [ ] **Phase 6: github** — Verify GitHub installation ownership before authorizing repository access
- [ ] **Phase 7: providers** — Discover Vercel and Supabase projects with server-side credentials
- [ ] **Phase 8: queue** — Claim durable jobs with leases and record progress
- [x] **Phase 9: findings** — Validate BYOK output against collected evidence and persist findings
- [x] **Phase 10: mcp** — Protect tools by origin, token scope, expiry and rate limits
- [x] **Phase 11: design** — Apply approved Unslop graphite direction and evidence gutter
- [x] **Phase 12: quality** — Exercise production build, API, RLS and integration boundaries in CI
- [ ] **Phase 13: operations** — Document startup, telemetry, upgrade and recovery

## Phase Details

### Phase 1: tooling
**Goal**: Install GSD and Unslop and map the existing checkout
**Requirements**: DEV-01
**Success Criteria**:
1. Compare skill hashes and Codex discovery paths, verify seven map files
**Plans**: 1 plan
- [x] 01-01-PLAN.md

### Phase 2: architecture
**Goal**: Define tenant boundaries, evidence model and rollout
**Requirements**: DEV-02
**Success Criteria**:
1. Review PRD and TRD against original acceptance gates
**Plans**: 1 plan
- [x] 02-01-PLAN.md

### Phase 3: foundation
**Goal**: Separate configuration outages from auth errors, add request IDs, safe errors and headers
**Requirements**: DEV-03
**Success Criteria**:
1. Probe malformed JSON, CORS, missing bearer and missing Supabase configuration
**Plans**: 1 plan
- [x] 03-01-PLAN.md

### Phase 4: identity
**Goal**: Restore login and recovery, validate selected membership, provision profiles and roles under RLS
**Requirements**: DEV-04
**Success Criteria**:
1. Exercise isolated SQL as two users and verify denial plus email flow on staging
**Plans**: 1 plan
- [ ] 04-01-PLAN.md

### Phase 5: projects
**Goal**: Load counts without silent zeros and support project creation, editing, archive and history
**Requirements**: DEV-05
**Success Criteria**:
1. Check API query isolation, validation, pagination and failure handling
**Plans**: 1 plan
- [x] 05-01-PLAN.md

### Phase 6: github
**Goal**: Verify GitHub installation ownership before authorizing repository access
**Requirements**: DEV-06
**Success Criteria**:
1. Reject stale or mismatched state and verify restricted repositories with test installation
**Plans**: 1 plan
- [ ] 06-01-PLAN.md

### Phase 7: providers
**Goal**: Discover Vercel and Supabase projects with server-side credentials
**Requirements**: DEV-07
**Success Criteria**:
1. Test failed provider calls and match selected project to authorized evidence
**Plans**: 1 plan
- [ ] 07-01-PLAN.md

### Phase 8: queue
**Goal**: Claim durable jobs with leases and record progress
**Requirements**: DEV-08
**Success Criteria**:
1. Test concurrent claims, expiry, retried work and terminal states
**Plans**: 1 plan
- [ ] 08-01-PLAN.md

### Phase 9: findings
**Goal**: Validate BYOK output against collected evidence and persist findings
**Requirements**: DEV-09
**Success Criteria**:
1. Reject missing evidence, hallucinated references and malformed output
**Plans**: 1 plan
- [x] 09-01-PLAN.md

### Phase 10: mcp
**Goal**: Protect tools by origin, token scope, expiry and rate limits
**Requirements**: DEV-10
**Success Criteria**:
1. Test denied origins, revoked tokens and tenant scoped tool reads
**Plans**: 1 plan
- [x] 10-01-PLAN.md

### Phase 11: design
**Goal**: Apply approved Unslop graphite direction and evidence gutter
**Requirements**: DEV-11
**Success Criteria**:
1. Render narrow and wide screens and check keyboard navigation
**Plans**: 1 plan
- [x] 11-01-PLAN.md

### Phase 12: quality
**Goal**: Exercise production build, API, RLS and integration boundaries in CI
**Requirements**: DEV-12
**Success Criteria**:
1. Require passing tests, audit and browser workflows using test identities
**Plans**: 1 plan
- [x] 12-01-PLAN.md

### Phase 13: operations
**Goal**: Document startup, telemetry, upgrade and recovery
**Requirements**: DEV-13
**Success Criteria**:
1. Rehearse deployment and rollback on disposable staging before release
**Plans**: 1 plan
- [ ] 13-01-PLAN.md
