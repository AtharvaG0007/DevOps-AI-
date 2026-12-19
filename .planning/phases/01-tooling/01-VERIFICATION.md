---
phase: 01-tooling
status: passed
---
# Local verification

Installed @opengsd/gsd-core 1.25.0 on Node 24.22.3, npm 11.19.1, Codex 0.172.0-alpha.2. Codex skills/list returned 73 enabled GSD skills plus Unslop in the checkout. All 17 Unslop file hashes matched 7b01aa9. GSD init onboard moved from map-codebase to new-project to ready.

## Operational limits and next checks

Global defaults were read-only. Discovery used a temporary Codex home. Trust is required for hooks. Follow docs/development.md to reproduce local installations.
