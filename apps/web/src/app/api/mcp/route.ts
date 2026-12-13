import {createHash} from "node:crypto";
import {NextResponse} from "next/server";
import {createMcpHandler} from "mcp-handler";
import {McpServer} from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getInstallationToken} from "@/lib/github/app";
import {decryptSecret} from "@/lib/encryption";
import {getVercelDeployments,getVercelDeploymentEvents} from "@/lib/vercel";
import {getSupabaseRecentLogs} from "@/lib/supabase-logs";
import {redactSensitiveText} from "@/lib/redaction";
export const runtime="nodejs";
async function handle(request:Request){
 const auth=request.headers.get("authorization")??"";const match=auth.match(/^Bearer (devai_[A-Za-z0-9_-]+)$/);
 if(!match)return NextResponse.json({error:"Bearer MCP token required."},{status:401});
 const admin=createSupabaseAdminClient();const hash=createHash("sha256").update(match[1]).digest("hex");
 const {data:token,error}=await admin.from("api_tokens").select("id,workspace_id,expires_at,revoked_at").eq("token_hash",hash).maybeSingle();
 if(error||!token||token.revoked_at||(token.expires_at&&new Date(token.expires_at).getTime()<Date.now()))return NextResponse.json({error:"Invalid or expired MCP token."},{status:401});
 await admin.from("api_tokens").update({last_used_at:new Date().toISOString()}).eq("id",token.id);
 const minuteAgo=new Date(Date.now()-60_000).toISOString();
 const {count:recentRequests}=await admin.from("usage_records").select("id",{count:"exact",head:true}).eq("workspace_id",token.workspace_id).eq("event_type","mcp_request").gte("created_at",minuteAgo);
 if((recentRequests??0)>=60)return NextResponse.json({error:"Workspace MCP request limit reached. Try again shortly."},{status:429});
 await admin.from("usage_records").insert({workspace_id:token.workspace_id,event_type:"mcp_request",quantity:1,metadata:{token_id:token.id}});

 const handler=createMcpHandler(()=>{
  const server=new McpServer({name:"devops-ai",version:"0.1.0"});
  server.registerTool("get_workspace_overview",{description:"Get a safe summary of this authenticated DevOps AI workspace.",inputSchema:z.object({})},async()=>{
   const [{count:projectCount},{count:investigationCount},{data:integrations}]=await Promise.all([
    admin.from("projects").select("id",{count:"exact",head:true}).eq("workspace_id",token.workspace_id),
    admin.from("investigations").select("id",{count:"exact",head:true}).eq("workspace_id",token.workspace_id),
    admin.from("integrations").select("provider,status").eq("workspace_id",token.workspace_id)
   ]);
   return {content:[{type:"text",text:JSON.stringify({projects:projectCount??0,investigations:investigationCount??0,integrations:integrations??[]})}]};
  });
  server.registerTool("list_projects",{description:"List projects connected to the authenticated workspace.",inputSchema:z.object({})},async()=>{
   const {data,error}=await admin.from("projects").select("id,name,repository_full_name,default_branch,created_at").eq("workspace_id",token.workspace_id).order("created_at",{ascending:false}).limit(100);
   if(error)throw new Error("Unable to retrieve workspace projects.");
   return {content:[{type:"text",text:JSON.stringify(data??[])}]};
  });
  server.registerTool("list_github_repositories",{description:"List repositories available through the workspace GitHub App installation.",inputSchema:z.object({})},async()=>{
   const {data:integration}=await admin.from("integrations").select("external_account_id").eq("workspace_id",token.workspace_id).eq("provider","github").eq("status","connected").maybeSingle();
   if(!integration?.external_account_id)return {content:[{type:"text",text:"GitHub is not connected to this workspace."}]};
   const installationToken=await getInstallationToken(integration.external_account_id);
   const response=await fetch("https://api.github.com/installation/repositories?per_page=100",{headers:{Authorization:`Bearer ${installationToken}`,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},cache:"no-store"});
   if(!response.ok)throw new Error("GitHub repository lookup failed.");
   const body=await response.json();
   const repositories=(body.repositories??[]).map((r:{full_name:string;private:boolean;default_branch:string;html_url:string})=>({full_name:r.full_name,private:r.private,default_branch:r.default_branch,url:r.html_url}));
   return {content:[{type:"text",text:JSON.stringify(repositories)}]};
  });
  server.registerTool("list_vercel_deployments",{description:"List recent Vercel deployments for this authenticated workspace.",inputSchema:z.object({})},async()=>{
   const [{data:credential},{data:integration}]=await Promise.all([admin.from("integration_credentials").select("encrypted_value").eq("workspace_id",token.workspace_id).eq("provider","vercel_token").maybeSingle(),admin.from("integrations").select("metadata").eq("workspace_id",token.workspace_id).eq("provider","vercel").maybeSingle()]);
   if(!credential)return {content:[{type:"text",text:"Vercel is not connected."}]};
   const teamId=typeof integration?.metadata?.team_id==="string"?integration.metadata.team_id:undefined;
   const deployments=await getVercelDeployments(decryptSecret(credential.encrypted_value),10,teamId);
   return {content:[{type:"text",text:JSON.stringify(deployments.map(d=>({id:d.uid,name:d.name,state:d.state,createdAt:d.createdAt,url:d.url,commitSha:d.meta?.githubCommitSha,branch:d.meta?.githubCommitRef})))}]};
  });
  server.registerTool("get_failed_vercel_build_events",{description:"Retrieve recent build events for up to two failed Vercel deployments in this workspace.",inputSchema:z.object({})},async()=>{
   const [{data:credential},{data:integration}]=await Promise.all([admin.from("integration_credentials").select("encrypted_value").eq("workspace_id",token.workspace_id).eq("provider","vercel_token").maybeSingle(),admin.from("integrations").select("metadata").eq("workspace_id",token.workspace_id).eq("provider","vercel").maybeSingle()]);
   if(!credential)return {content:[{type:"text",text:"Vercel is not connected."}]};
   const vercelToken=decryptSecret(credential.encrypted_value);
   const teamId=typeof integration?.metadata?.team_id==="string"?integration.metadata.team_id:undefined;
   const deployments=await getVercelDeployments(vercelToken,10,teamId);
   const failed=deployments.filter(d=>["ERROR","CANCELED","CANCELLED"].includes(String(d.state).toUpperCase())).slice(0,2);
   const results=[];
   for(const deployment of failed){try{const events=await getVercelDeploymentEvents(vercelToken,deployment.uid,teamId);results.push({deployment:deployment.name,state:deployment.state,events:events.slice(-60).map(e=>({type:e.type,level:e.level,text:redactSensitiveText(e.text??""),created:e.created??e.date}))});}catch{results.push({deployment:deployment.name,error:"Build events unavailable"});}}
   return {content:[{type:"text",text:JSON.stringify(results)}]};
  });
  server.registerTool("supabase_get_recent_logs",{description:"Retrieve a bounded recent diagnostic log sample from the connected Supabase project.",inputSchema:z.object({})},async()=>{
   const [{data:credential},{data:integration}]=await Promise.all([
    admin.from("integration_credentials").select("encrypted_value").eq("workspace_id",token.workspace_id).eq("provider","supabase_pat").maybeSingle(),
    admin.from("integrations").select("metadata").eq("workspace_id",token.workspace_id).eq("provider","supabase").maybeSingle()
   ]);
   const projectRef=integration?.metadata?.project_ref;
   if(!credential||typeof projectRef!=="string")return {content:[{type:"text",text:"Supabase is not connected."}]};
   const logs=await getSupabaseRecentLogs(decryptSecret(credential.encrypted_value),projectRef,1);
   return {content:[{type:"text",text:JSON.stringify(logs.slice(0,50).map((log:unknown)=>redactSensitiveText(JSON.stringify(log))))}]};
  });
  return server;
 });
 return handler(request);
}
function allowedOrigins(){return (process.env.MCP_ALLOWED_ORIGINS??"").split(",").map(x=>x.trim()).filter(Boolean);}
function withCors(request:Request,response:Response){
 const origin=request.headers.get("origin");
 if(!origin||!allowedOrigins().includes(origin))return response;
 const headers=new Headers(response.headers);
 headers.set("Access-Control-Allow-Origin",origin);
 headers.set("Access-Control-Allow-Methods","GET, POST, DELETE, OPTIONS");
 headers.set("Access-Control-Allow-Headers","Authorization, Content-Type, Mcp-Protocol-Version");
 headers.set("Access-Control-Expose-Headers","Mcp-Session-Id, Mcp-Protocol-Version");
 headers.append("Vary","Origin");
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function dispatch(request:Request){return withCors(request,await handle(request));}
export async function OPTIONS(request:Request){
 const origin=request.headers.get("origin");
 if(!origin||!allowedOrigins().includes(origin))return new Response(null,{status:403});
 return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, POST, DELETE, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type, Mcp-Protocol-Version","Access-Control-Max-Age":"86400","Vary":"Origin"}});
}
export async function POST(request:Request){return dispatch(request);}
export async function GET(request:Request){return dispatch(request);}
export async function DELETE(request:Request){return dispatch(request);}
