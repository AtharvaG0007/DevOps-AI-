-- Apply as migration owner. The API must enforce membership before privileged writes.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 500),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_workspace_idx on public.notifications(workspace_id,created_at desc);
create index audit_logs_workspace_idx on public.audit_logs(workspace_id,created_at desc);
alter table public.profiles enable row level security;
alter table public.notifications enable row level security;
revoke all on public.profiles,public.notifications from public,anon,authenticated;
grant select, insert(id,display_name), update(id,display_name) on public.profiles to authenticated;
grant select on public.notifications to authenticated;
grant all on public.profiles,public.notifications to service_role;
create policy own_profile on public.profiles for all to authenticated
  using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy member_notifications on public.notifications for select to authenticated
  using (exists(select 1 from public.workspace_members m
    where m.user_id=(select auth.uid()) and m.workspace_id=notifications.workspace_id));

create function private.touch_profile() returns trigger language plpgsql set search_path='' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger profile_updated before update on public.profiles
  for each row execute function private.touch_profile();

-- Provision future signups without embedding email addresses in public slugs.
create or replace function private.handle_new_user_workspace()
returns trigger language plpgsql security definer set search_path='' as $$
declare wid uuid;
begin
  insert into public.profiles(id) values (new.id);
  insert into public.workspaces(name,slug,created_by)
    values ('My workspace','ws-'||gen_random_uuid(),new.id) returning id into wid;
  insert into public.workspace_members(workspace_id,user_id,role) values(wid,new.id,'owner');
  return new;
end $$;
insert into public.profiles(id) select id from auth.users on conflict do nothing;
-- Existing users without membership can create a workspace explicitly. Do not
-- auto-enroll removed users or infer an existing tenant from their domain.
create function public.create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); wid uuid;
begin
  if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 100 then
    raise exception 'Invalid workspace name' using errcode='22023';
  end if;
  insert into public.workspaces(name,slug,created_by)
    values(trim(p_name),'ws-'||gen_random_uuid(),uid) returning id into wid;
  insert into public.workspace_members(workspace_id,user_id,role) values(wid,uid,'owner');
  return wid;
end $$;

-- Serialize changes per workspace and check both the old and requested roles.
create function private.change_member(wid uuid, subject uuid, desired text)
returns void language plpgsql set search_path='' as $$
declare actor text; previous text;
begin
  perform 1 from public.workspaces where id=wid for update;
  select role into actor from public.workspace_members where workspace_id=wid and user_id=auth.uid();
  select role into previous from public.workspace_members where workspace_id=wid and user_id=subject;
  if actor is null or actor not in ('admin','owner') or previous='owner'
    or (actor='admin' and (previous='admin' or desired='admin')) then
    raise exception 'Member operation denied' using errcode='42501';
  end if;
  if desired is null then
    delete from public.workspace_members where workspace_id=wid and user_id=subject;
    if not found then raise no_data_found; end if;
  else
    if not exists(select from auth.users where id=subject) then raise no_data_found; end if;
    insert into public.workspace_members(workspace_id,user_id,role) values(wid,subject,desired)
      on conflict(workspace_id,user_id) do update set role=excluded.role;
  end if;
end $$;
revoke all on function private.change_member(uuid,uuid,text) from public,anon,authenticated;
create function public.set_workspace_member(target_workspace uuid,target_user uuid,new_role text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if new_role is null or new_role not in ('admin','member') then
    raise exception 'Invalid role' using errcode='42501';
  end if;
  perform private.change_member(target_workspace,target_user,new_role);
end $$;
create function public.remove_workspace_member(target_workspace uuid,target_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform private.change_member(target_workspace,target_user,null);
end $$;
revoke all on function public.create_workspace(text),public.set_workspace_member(uuid,uuid,text),
  public.remove_workspace_member(uuid,uuid) from public,anon,authenticated;
grant execute on function public.create_workspace(text),public.set_workspace_member(uuid,uuid,text),
  public.remove_workspace_member(uuid,uuid) to authenticated;

alter table public.projects add column archived_at timestamptz;
alter table public.projects add constraint project_identity unique (id,workspace_id);
-- Keep the original ON DELETE SET NULL FK. A deferred second check enforces
-- tenant agreement and allows the original delete action to clear project_id.
alter table public.investigations add constraint investigation_project_workspace
  foreign key (project_id,workspace_id) references public.projects(id,workspace_id)
  deferrable initially deferred;
create index investigations_project_idx on public.investigations(project_id,workspace_id,created_at desc);

-- Supabase may assign broad default grants. Restrict identity and integration
-- mutations to checked RPCs and the server even if default privileges change.
revoke all on public.projects,public.integrations,public.api_tokens,public.investigations,
  public.workspace_members,public.workspaces,public.integration_credentials,
  public.investigation_evidence,public.diagnoses,public.usage_records,public.audit_logs
  from public,anon,authenticated;
grant select on public.projects,public.integrations,public.investigations,public.workspace_members,
  public.workspaces,public.investigation_evidence,public.diagnoses,public.usage_records,
  public.audit_logs to authenticated;
grant update(name) on public.workspaces to authenticated;

create function private.log_workspace_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare item jsonb; wid uuid; subject text;
begin
  item := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  wid := (item->>'workspace_id')::uuid;
  subject := coalesce(item->>'user_id',item->>'id');
  if exists(select from public.workspaces where id=wid) then
    insert into public.audit_logs(workspace_id,actor_id,action,resource_type,resource_id)
      values (wid,auth.uid(),lower(tg_table_name||'.'||tg_op),tg_table_name,subject);
  end if;
  return null;
end $$;
create trigger member_audit after insert or update or delete on public.workspace_members
  for each row execute function private.log_workspace_change();
create trigger project_audit after insert or update or delete on public.projects
  for each row execute function private.log_workspace_change();
create trigger integration_audit after insert or update or delete on public.integrations
  for each row execute function private.log_workspace_change();
create trigger token_audit after insert or update of revoked_at or delete on public.api_tokens
  for each row execute function private.log_workspace_change();

-- A verified installation must belong to a single tenant.
create unique index connected_github_installation on public.integrations(external_account_id)
  where provider='github' and status='connected';

create function private.token_limit() returns trigger language plpgsql set search_path='' as $$
begin
  if new.revoked_at is null and (new.expires_at is null or new.expires_at>now()) then
    perform 1 from public.workspaces where id=new.workspace_id for update;
    if (select count(*) from public.api_tokens where workspace_id=new.workspace_id
        and id<>new.id and revoked_at is null and (expires_at is null or expires_at>now()))>=10 then
      raise exception 'Workspace token limit reached' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger active_token_limit before insert or update of revoked_at,expires_at,workspace_id
  on public.api_tokens for each row execute function private.token_limit();

commit;
