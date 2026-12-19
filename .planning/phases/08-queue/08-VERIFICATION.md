---
phase: 08-queue
status: human_needed
---
# Local verification

PostgreSQL tests cover lease fencing, retry exhaustion, atomic finish, evidence links and failure notifications. HTTP tests check enqueue and progress.

## Operational limits and next checks

Run parallel workers and terminate one during processing in staging. Verify bounded retries and observe possible duplicate model charges.
