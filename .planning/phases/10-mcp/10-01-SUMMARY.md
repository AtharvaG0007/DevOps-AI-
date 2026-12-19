# MCP settings and token management

Settings exposes token creation, one-time copy, expiry, last use and revocation to workspace administrators. Issuance stores a digest, sets no-store on the response and relies on migration 003 to serialize the active token cap. Revocation checks both token and workspace IDs. Both mutations record audit events. Application type checking passed. The live client acceptance procedure is in docs/integrations.md. Verify transport and quota tests separately from live provider calls.
