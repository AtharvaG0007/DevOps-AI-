-- Serialize the rolling quota per workspace across API replicas.
create index usage_mcp_window on public.usage_records(workspace_id,created_at)
where event_type='mcp_request';

create function public.consume_mcp_request(p_token uuid,p_workspace uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text, 5));
  perform 1 from public.api_tokens where id=p_token and workspace_id=p_workspace
    and revoked_at is null and (expires_at is null or expires_at > clock_timestamp()) for update;
  if not found then return false; end if;
  if (select count(*) from public.usage_records where workspace_id=p_workspace
    and event_type='mcp_request' and created_at > clock_timestamp()-interval '1 minute') >= 60
    then return false;
  end if;
  insert into public.usage_records(workspace_id,event_type,quantity,metadata,created_at)
    values(p_workspace,'mcp_request',1,jsonb_build_object('token_id',p_token),clock_timestamp());
  update public.api_tokens set last_used_at=clock_timestamp() where id=p_token;
  return true;
end $$;
revoke execute on function public.consume_mcp_request(uuid,uuid) from public,anon,authenticated;
grant execute on function public.consume_mcp_request(uuid,uuid) to service_role;
