-- Deploy after 003. Rows from older API versions have null kind and cannot trigger paid work.
alter table public.projects add column vercel_project_id text, add column supabase_project_ref text;
alter table public.investigations
  add column kind text check(kind in ('deployment','build','runtime','repository','configuration','database')),
  add column claim_id uuid,
  add column lease_until timestamptz,
  add column attempts integer not null default 0,
  add column failure_reason text,
  add column resolved_at timestamptz,
  add column feedback text check(length(feedback) <= 1000);

create index investigations_dispatch_idx on public.investigations(created_at)
  where kind is not null and status in ('queued','running');
create index evidence_parent_idx on public.investigation_evidence(investigation_id);

create table public.investigation_events (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  event text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index investigation_events_parent_idx on public.investigation_events(investigation_id,created_at);
create table public.investigation_findings (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null unique references public.investigations(id) on delete cascade,
  evidence_ids uuid[] not null check(cardinality(evidence_ids)>0),
  probable_cause text not null,
  interpretation text not null,
  confidence numeric(4,3) not null check(confidence between 0 and 1),
  actions text[] not null,
  limitations text[] not null,
  created_at timestamptz not null default now()
);
alter table public.investigation_events enable row level security;
alter table public.investigation_findings enable row level security;
create policy "read visible events" on public.investigation_events for select to authenticated
  using(exists(select from public.investigations i where i.id=investigation_id));
create policy "read visible findings" on public.investigation_findings for select to authenticated
  using(exists(select from public.investigations i where i.id=investigation_id));
revoke all on public.investigation_events,public.investigation_findings from public,anon,authenticated;
grant select on public.investigation_events,public.investigation_findings to authenticated;
grant all on public.investigation_events,public.investigation_findings to service_role;
revoke insert,update,delete on public.investigations from public,anon,authenticated;

create function public.enqueue_investigation(p_workspace uuid,p_user uuid,p_project uuid,p_kind text,p_question text)
returns uuid language plpgsql set search_path = public,pg_temp as $$
declare job uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text, 0));
  if not exists(select from workspace_members where workspace_id=p_workspace and user_id=p_user)
    or not exists(select from projects where workspace_id=p_workspace and id=p_project and archived_at is null)
    then raise exception 'Project unavailable' using errcode='P1001'; end if;
  if (select count(*) from investigations where workspace_id=p_workspace and created_at >= now()-interval '1 minute') >= 5
    then raise exception 'Workspace limit' using errcode='P1002'; end if;
  if not exists(select from integration_credentials where workspace_id=p_workspace and provider='ai_openai')
    then raise exception 'Missing AI credential' using errcode='P1003'; end if;
  insert into investigations(workspace_id,project_id,title,question,kind,provider,model,created_by)
    values(p_workspace,p_project,left(p_question,90),p_question,p_kind,'openai','gpt-4o-mini',p_user) returning id into job;
  insert into investigation_events(investigation_id,event) values(job,'queued');
  insert into usage_records(workspace_id,event_type,metadata) values(p_workspace,'investigation_started',jsonb_build_object('investigation_id',job));
  insert into audit_logs(workspace_id,actor_id,action,resource_type,resource_id)
    values(p_workspace,p_user,'investigation_started','investigation',job::text);
  return job;
end $$;

-- A unique random claim ID for each attempt fences stale workers.
create function public.claim_investigation(p_worker uuid)
returns setof public.investigations language plpgsql set search_path = public,pg_temp as $$
declare job investigations%rowtype;
begin
  if p_worker is null then raise exception 'Claim ID required'; end if;
  with expired as (
    update investigations set status='failed',failure_reason='Worker retry limit reached',
      completed_at=now(),lease_until=null,claim_id=null
    where kind is not null and status='running' and attempts>=3 and lease_until<=now() returning id
  ) insert into investigation_events(investigation_id,event) select id,'failed' from expired;
  select * into job from investigations
    where kind is not null and attempts<3 and
      (status='queued' or (status='running' and lease_until<=now()))
    order by created_at limit 1 for update skip locked;
  if not found then return; end if;
  update investigations set status='running',attempts=attempts+1,
    claim_id=p_worker,lease_until=now()+interval '5 minutes'
    where id=job.id returning * into job;
  insert into investigation_events(investigation_id,event) values(job.id,'running');
  return next job;
end $$;

create function public.finish_investigation(p_id uuid,p_worker uuid,p_evidence jsonb,p_finding jsonb,p_error text)
returns boolean language plpgsql set search_path = public,pg_temp as $$
declare job investigations%rowtype; refs uuid[]; outcome text;
begin
  select * into job from investigations where id=p_id and claim_id=p_worker
    and status='running' and lease_until>now() for update;
  if not found then return false; end if;
  insert into investigation_evidence(id,investigation_id,source,label,excerpt,source_url)
    select e.id,p_id,e.source,e.label,e.excerpt,e.source_url from jsonb_to_recordset(p_evidence)
    as e(id uuid,source text,label text,excerpt text,source_url text);
  if p_error is null then
    refs := array(select jsonb_array_elements_text(p_finding->'evidence_ids')::uuid);
    if exists(select from unnest(refs) r where not exists
      (select from investigation_evidence where investigation_id=p_id and id=r))
      then raise exception 'Unknown evidence'; end if;
    insert into investigation_findings(investigation_id,evidence_ids,probable_cause,interpretation,confidence,actions,limitations)
      values(p_id,refs,p_finding->>'probable_cause',p_finding->>'interpretation',(p_finding->>'confidence')::numeric,
        array(select jsonb_array_elements_text(p_finding->'actions')),array(select jsonb_array_elements_text(p_finding->'limitations')));
    outcome := 'completed';
  else
    outcome := 'failed';
  end if;
  update investigations set status=outcome,claim_id=null,lease_until=null,completed_at=now(),
    summary=p_finding->>'interpretation',confidence=(p_finding->>'confidence')::numeric,failure_reason=p_error where id=p_id;
  insert into investigation_events(investigation_id,event) values(p_id,outcome);
  insert into usage_records(workspace_id,event_type,metadata)
    values(job.workspace_id,'investigation_'||outcome,jsonb_build_object('investigation_id',p_id));
  insert into audit_logs(workspace_id,actor_id,action,resource_type,resource_id)
    values(job.workspace_id,job.created_by,'investigation_'||outcome,'investigation',p_id::text);
  return true;
end $$;
revoke all on function public.enqueue_investigation(uuid,uuid,uuid,text,text), public.claim_investigation(uuid),
 public.finish_investigation(uuid,uuid,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.enqueue_investigation(uuid,uuid,uuid,text,text), public.claim_investigation(uuid),
 public.finish_investigation(uuid,uuid,jsonb,jsonb,text) to service_role;
