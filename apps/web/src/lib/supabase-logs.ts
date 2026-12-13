import "server-only";
export async function getSupabaseRecentLogs(token:string,projectRef:string,hours=1){
 const end=new Date();const start=new Date(end.getTime()-Math.min(Math.max(hours,1),24)*60*60*1000);
 const sql="select timestamp, event_message, source, log_attributes['response.status_code'] as status_code, log_attributes['request.path'] as request_path from logs where source in ('edge_logs','postgres_logs') order by timestamp desc limit 100";
 const params=new URLSearchParams({sql,iso_timestamp_start:start.toISOString(),iso_timestamp_end:end.toISOString()});
 const response=await fetch("https://api.supabase.com/v1/projects/"+encodeURIComponent(projectRef)+"/analytics/endpoints/logs?"+params.toString(),{headers:{Authorization:"Bearer "+token},cache:"no-store"});
 if(!response.ok)throw new Error("Supabase logs API request failed.");
 const body=await response.json();if(body.error)throw new Error("Supabase logs query returned an error.");
 return Array.isArray(body.result)?body.result:[];
}
