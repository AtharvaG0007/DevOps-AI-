-- Remove the legacy subscription table for projects that already applied 001_initial_schema.sql.
-- Workspace membership and project data are retained.
drop table if exists public.subscriptions cascade;
