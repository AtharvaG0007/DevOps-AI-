# DevOps AI
## Core Value
Help an engineer explain a failure from authorized, traceable evidence. Keep provider records separate from model inference.
## Requirements
See REQUIREMENTS.md and docs/PRD.md. Build on the existing Vite and Express applications. Commit and push to main authorized after implementation. Deployment remains separate.
## Key Decisions
Use Supabase Auth and membership RLS for interactive access, server-only encrypted credentials and a PostgreSQL queue for asynchronous work. Preserve the legacy read path. Graphite and restrained lime direction approved.
