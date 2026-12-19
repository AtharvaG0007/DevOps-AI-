---
phase: 09-findings
plan: 01
---
# Evidence and findings

The worker reads connected project sources and separates unavailable providers from observations. The model adapter receives bounded evidence. Zod validates all finding fields and the adapter checks cited UUIDs against the observed set. PostgreSQL also verifies the parent relationship. The web page exposes observations, model inference, confidence, next checks and gaps separately. Historical diagnoses remain readable.

Five Node tests in apps/api/src/lib/findings.test.ts passed using local fixtures and intercepted HTTP requests. Coverage includes invalid model output, missing evidence, fabricated citations, provider failures, redaction, workspace project mismatch and fenced worker failure. External provider requests and an authenticated browser review require disposable staging credentials. No claim of semantic model accuracy or production acceptance.
