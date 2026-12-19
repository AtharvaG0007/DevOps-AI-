begin;

-- Only the server can supply verified metadata and an encrypted envelope.
create function public.save_provider_credential(
  p_workspace uuid, p_user uuid, p_provider text, p_encrypted text, p_metadata jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
  key_name text := case p_provider
    when 'openai' then 'ai_openai'
    when 'vercel' then 'vercel_token'
    when 'supabase' then 'supabase_pat'
  end;
begin
  if key_name is null or p_encrypted='' or jsonb_typeof(p_metadata)<>'object' then
    raise exception 'Invalid credential parameters' using errcode='22023';
  end if;
  -- Serialize concurrent save and disconnect even before a credential exists.
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||p_provider, 6));
  perform 1 from public.workspace_members
    where workspace_id=p_workspace and user_id=p_user and role in ('owner','admin')
    for share;
  if not found then raise exception 'Access denied' using errcode='42501'; end if;

  if p_encrypted is null then
    delete from public.integration_credentials where workspace_id=p_workspace and provider=key_name;
    if p_provider <> 'openai' then
      update public.integrations set status='disconnected',metadata='{}',updated_at=now()
        where workspace_id=p_workspace and provider=p_provider;
    end if;
  else
    insert into public.integration_credentials(workspace_id,provider,encrypted_value)
      values(p_workspace,key_name,p_encrypted)
      on conflict(workspace_id,provider) do update
      set encrypted_value=excluded.encrypted_value,updated_at=now();
    if p_provider <> 'openai' then
      insert into public.integrations(workspace_id,provider,status,metadata)
        values(p_workspace,p_provider,'connected',coalesce(p_metadata,'{}'))
        on conflict(workspace_id,provider) do update
        set status=excluded.status,metadata=excluded.metadata,updated_at=now();
    end if;
  end if;
  insert into public.audit_logs(workspace_id,actor_id,action,resource_type,resource_id)
    values(p_workspace,p_user,case when p_encrypted is null then 'credential.removed' else 'credential.saved' end,
      'credential',p_provider);
end $$;
revoke all on function public.save_provider_credential(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_provider_credential(uuid,uuid,text,text,jsonb) to service_role;

-- Keep notification text independent of logs and provider errors.
create function private.notify_failed_investigation() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into public.notifications(workspace_id,message)
    values(new.workspace_id,'Investigation '||new.id||' failed. Review its evidence before retrying.');
  return null;
end $$;
create trigger investigation_failure after update of status on public.investigations
  for each row when (new.status='failed' and old.status is distinct from new.status)
  execute function private.notify_failed_investigation();

commit;
