---
phase: 02-architecture
plan: 01
---
# 02-architecture

Seven baseline reports identify the data flow, API boundaries and tenant risks. docs/PRD.md and docs/TRD.md specify the acceptance journeys and architecture. PostgreSQL supplies job leases and the existing Express service remains the API.

Keep the initial model adapter to OpenAI. Additional adapters require separate review.
