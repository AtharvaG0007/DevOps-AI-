-- Disposable migrated test database only.
do $$
declare
  u uuid := gen_random_uuid(); w uuid; p uuid; job uuid; e uuid := gen_random_uuid();
  worker uuid := gen_random_uuid(); retry uuid := gen_random_uuid(); claimant uuid;
  finding jsonb; evidence jsonb;
begin
  if has_function_privilege('authenticated','public.claim_investigation(uuid)','execute')
    or has_function_privilege('anon','public.enqueue_investigation(uuid,uuid,uuid,text,text)','execute')
    or has_function_privilege('authenticated','public.finish_investigation(uuid,uuid,jsonb,jsonb,text)','execute')
    then raise exception 'Job control exposed'; end if;
  insert into auth.users(id,email) values(u,'queue@example.invalid');
  select workspace_id into strict w from public.workspace_members where user_id=u;
  insert into public.projects(workspace_id,name) values(w,'queue-test') returning id into p;
  insert into public.integration_credentials(workspace_id,provider,encrypted_value) values(w,'ai_openai','test');
  set local role service_role;
  begin
    perform public.enqueue_investigation(w,gen_random_uuid(),p,'build','Why did it fail?');
    raise exception 'Foreign user accepted';
  exception when sqlstate 'P1001' then null; end;
  job := public.enqueue_investigation(w,u,p,'build','Why did it fail?');
  select id into strict claimant from public.claim_investigation(worker);
  if claimant<>job or exists(select from public.claim_investigation(retry)) then raise exception 'Duplicate claim'; end if;
  update public.investigations set lease_until=now()-interval '1 second' where id=job;
  select id into strict claimant from public.claim_investigation(retry);
  if claimant<>job or public.finish_investigation(job,worker,'[]',null,'stale') then raise exception 'Lost fencing'; end if;
  evidence := jsonb_build_array(jsonb_build_object('id',e,'source','github','label','CI','excerpt','failure'));
  finding := jsonb_build_object('probable_cause','Test failure','confidence',0.7,'interpretation','Review failing test',
    'actions',array['Review'],'limitations',array['No logs'],'evidence_ids',array[gen_random_uuid()]);
  begin
    perform public.finish_investigation(job,retry,evidence,finding,null);
    raise exception 'Bad reference accepted';
  exception when raise_exception then if sqlerrm<>'Unknown evidence' then raise; end if; end;
  if exists(select from public.investigation_evidence where investigation_id=job) then raise exception 'Partial write'; end if;
  finding := jsonb_set(finding,'{evidence_ids}',to_jsonb(array[e]));
  if not public.finish_investigation(job,retry,evidence,finding,null) then raise exception 'Completion rejected'; end if;
  if not exists(select from public.investigation_findings where investigation_id=job and evidence_ids=array[e])
    or not exists(select from public.investigations where id=job and status='completed' and attempts=2)
    or (select count(*) from public.investigation_events where investigation_id=job)<>4
    then raise exception 'Missing output'; end if;
  job := public.enqueue_investigation(w,u,p,'deployment','Why did deployment fail?');
  for i in 1..3 loop
    select id into strict claimant from public.claim_investigation(gen_random_uuid());
    update public.investigations set lease_until=now()-interval '1 second' where id=job;
  end loop;
  perform public.claim_investigation(worker);
  if not exists(select from public.investigations where id=job and status='failed' and attempts=3)
    then raise exception 'Retry limit failed'; end if;
end $$;
