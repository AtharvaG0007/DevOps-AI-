import {createHash} from "node:crypto";
import {NextResponse} from "next/server";
import {createMcpHandler} from "mcp-handler";
import {McpServer} from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getInstallationToken} from "@/lib/github/app";
export const runtime="nodejs";
async function handle(request:Request){
 const auth=request.headers.get("authorization")??"";const match=auth.match(/^Bearer (devai_[A-Za-z0-9_-]+)$/);
 if(!match)return NextResponse.json({error:"Bearer MCP token required."},{status:401});
 const admin=createSupabaseAdminClient();const hash=createHash("sha256").update(match[1]).digest("hex");
 const {data:token,error}=await admin.from("api_tokens").select("id,workspace_id,expires_at,revoked_at").eq("token_hash",hash).maybeSingle();
 if(error||!token||token.revoked_at||(token.expires_at&&new Date(token.expires_at).getTime()<Date.now()))return NextResponse.json({error:"Invalid or expired MCP token."},{status:401});
 await admin.from("api_tokens").update({last_used_at:new Date().toISOString()}).eq("id",token.id);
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
  return server;
 },{responseMode:"json"});
 return handler.fetch(request);
}
export async function POST(request:Request){return handle(request);}
export async function GET(request:Request){return handle(request);}
export async function DELETE(request:Request){return handle(request);}
