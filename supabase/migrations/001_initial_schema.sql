-- DevOps AI: multi-tenant foundation. Apply in Supabase SQL Editor.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  created_at timestamptz not null default now(),
  primary key(workspace_id,user_id)
);
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  repository_full_name text,
  default_branch text,
  created_at timestamptz not null default now(),
  unique(workspace_id,repository_full_name)
);
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null check(provider in ('github','vercel','supabase')),
  status text not null default 'pending' check(status in ('pending','connected','error','disconnected')),
  external_account_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,provider)
);
-- Secrets are backend-only. Do not grant this table to anon/authenticated.
create table public.integration_credentials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null,
  encrypted_value text not null,
  key_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,provider)
);
create table public.investigations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  question text not null,
  status text not null default 'queued' check(status in ('queued','running','completed','failed')),
  summary text,
  confidence numeric(4,3),
  provider text,
  model text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create table public.investigation_evidence (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  source text not null,
  label text not null,
  excerpt text,
  source_url text,
  collected_at timestamptz not null default now()
);
create table public.diagnoses (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null unique references public.investigations(id) on delete cascade,
  likely_cause text not null,
  confidence numeric(4,3),
  explanation text not null,
  recommended_steps jsonb not null default '[]'::jsonb,
  requires_verification boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.usage_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_type text not null,
  quantity integer not null default 1 check(quantity > 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  plan_key text not null default 'free',
  status text not null default 'active',
  billing_provider text,
  provider_customer_id text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  resource_type text,
  resource_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index workspace_members_user_idx on public.workspace_members(user_id);
create index projects_workspace_idx on public.projects(workspace_id);
create index integrations_workspace_idx on public.integrations(workspace_id);
create index investigations_workspace_created_idx on public.investigations(workspace_id,created_at desc);
create index usage_workspace_created_idx on public.usage_records(workspace_id,created_at desc);

-- Private trigger function creates one personal workspace for each new auth user.
create or replace function private.handle_new_user_workspace()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare new_workspace_id uuid; base_slug text;
begin
  base_slug := lower(regexp_replace(coalesce(new.email,'workspace'),'[^a-zA-Z0-9]+','-','g'));
  insert into public.workspaces(name,slug,created_by)
  values ('My workspace',base_slug || '-' || substr(gen_random_uuid()::text,1,8),new.id)
  returning id into new_workspace_id;
  insert into public.workspace_members(workspace_id,user_id,role) values(new_workspace_id,new.id,'owner');
  insert into public.subscriptions(workspace_id,plan_key,status) values(new_workspace_id,'free','active');
  return new;
end;
$$;
revoke all on function private.handle_new_user_workspace() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_workspace on auth.users;
create trigger on_auth_user_created_workspace after insert on auth.users
for each row execute procedure private.handle_new_user_workspace();

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.projects enable row level security;
alter table public.integrations enable row level security;
alter table public.integration_credentials enable row level security;
alter table public.investigations enable row level security;
alter table public.investigation_evidence enable row level security;
alter table public.diagnoses enable row level security;
alter table public.api_tokens enable row level security;
alter table public.usage_records enable row level security;
alter table public.subscriptions enable row level security;
alter table public.audit_logs enable row level security;

-- Members can see only their own membership row. Other table policies use this
-- row to establish tenant membership without recursive membership-table policies.
create policy "read own membership" on public.workspace_members for select to authenticated
using (user_id = (select auth.uid()));
create policy "members read workspace" on public.workspaces for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=id and wm.user_id=(select auth.uid())));
create policy "owners update workspace" on public.workspaces for update to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')))
with check (exists(select 1 from public.workspace_members wm where wm.workspace_id=id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')));
create policy "members read projects" on public.projects for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));
create policy "admins manage projects" on public.projects for all to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')))
with check (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')));
create policy "members read integrations" on public.integrations for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));
create policy "admins manage integrations" on public.integrations for all to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')))
with check (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')));
create policy "members read investigations" on public.investigations for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));
create policy "members create investigations" on public.investigations for insert to authenticated
with check (created_by=(select auth.uid()) and exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));
create policy "members read evidence" on public.investigation_evidence for select to authenticated
using (exists(select 1 from public.investigations i join public.workspace_members wm on wm.workspace_id=i.workspace_id where i.id=investigation_id and wm.user_id=(select auth.uid())));
create policy "members read diagnoses" on public.diagnoses for select to authenticated
using (exists(select 1 from public.investigations i join public.workspace_members wm on wm.workspace_id=i.workspace_id where i.id=investigation_id and wm.user_id=(select auth.uid())));
create policy "admins manage api tokens" on public.api_tokens for all to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')))
with check (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin')));
create policy "members read usage" on public.usage_records for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));
create policy "members read subscription" on public.subscriptions for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));
create policy "members read audit" on public.audit_logs for select to authenticated
using (exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid())));

-- No authenticated/anon privileges on integration_credentials. Server-side privileged
-- code must use a dedicated secret key and perform workspace membership checks first.
revoke all on public.integration_credentials from anon, authenticated;
grant usage on schema public to authenticated;
grant select,update on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select,insert,update,delete on public.projects,public.integrations,public.api_tokens to authenticated;
grant select,insert on public.investigations to authenticated;
grant select on public.investigation_evidence,public.diagnoses,public.usage_records,public.subscriptions,public.audit_logs to authenticated;
