import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {encryptSecret} from "@/lib/encryption";
import {getVercelDeployments} from "@/lib/vercel";
import {getSupabaseRecentLogs} from "@/lib/supabase-logs";
const allowed=["openai","vercel","supabase"] as const;
export async function POST(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await request.json().catch(()=>null) as {provider?:string;apiKey?:string;projectRef?:string;teamId?:string}|null;
 if(!body||!allowed.includes(body.provider as typeof allowed[number])||typeof body.apiKey!=="string"||body.apiKey.length<12||body.apiKey.length>500)return NextResponse.json({error:"Choose a supported provider and enter a valid credential."},{status:400});
 if(body.provider==="vercel"&&body.teamId&&body.teamId.length>100)return NextResponse.json({error:"Invalid Vercel team ID."},{status:400});
 if(body.provider==="supabase"&&(!body.projectRef||!/^[a-z0-9]{15,25}$/i.test(body.projectRef)))return NextResponse.json({error:"A valid Supabase project reference is required."},{status:400});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 try{
  if(body.provider==="openai"){const check=await fetch("https://api.openai.com/v1/models",{headers:{Authorization:"Bearer "+body.apiKey},cache:"no-store"});if(!check.ok)return NextResponse.json({error:"OpenAI rejected this API key. Check the key and project access."},{status:400});}
  else if(body.provider==="vercel"){await getVercelDeployments(body.apiKey,1,body.teamId);}
  else if(body.provider==="supabase"){await getSupabaseRecentLogs(body.apiKey,body.projectRef!,1);}
 }catch{return NextResponse.json({error:"The provider connection test failed. Verify the token, project reference and read permissions."},{status:400});}

 try{const admin=createSupabaseAdminClient();const keyName=body.provider==="openai"?"ai_openai":body.provider==="vercel"?"vercel_token":"supabase_pat";
 const {error}=await admin.from("integration_credentials").upsert({workspace_id:member.workspace_id,provider:keyName,encrypted_value:encryptSecret(body.apiKey),key_version:1},{onConflict:"workspace_id,provider"});if(error)throw error;
 if(body.provider!=="openai"){const metadata=body.provider==="supabase"?{credential_configured:true,project_ref:body.projectRef}:{credential_configured:true,team_id:body.teamId||null};const {error:integrationError}=await admin.from("integrations").upsert({workspace_id:member.workspace_id,provider:body.provider,status:"connected",metadata},{onConflict:"workspace_id,provider"});if(integrationError)throw integrationError;}
 await admin.from("audit_logs").insert({workspace_id:member.workspace_id,actor_id:user.id,action:"credential_updated",resource_type:"integration_credential",metadata:{provider:body.provider}});
 return NextResponse.json({ok:true,provider:body.provider});}catch{return NextResponse.json({error:"Unable to securely save credential. Verify server encryption and Supabase configuration."},{status:500});}
}

export async function DELETE(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const provider=new URL(request.url).searchParams.get("provider");if(!provider||!["openai","vercel","supabase"].includes(provider))return NextResponse.json({error:"Unsupported provider."},{status:400});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 const admin=createSupabaseAdminClient();const keyName=provider==="openai"?"ai_openai":provider==="vercel"?"vercel_token":"supabase_pat";
 const {error}=await admin.from("integration_credentials").delete().eq("workspace_id",member.workspace_id).eq("provider",keyName);if(error)return NextResponse.json({error:"Could not remove credential."},{status:500});
 if(provider!=="openai")await admin.from("integrations").update({status:"disconnected",metadata:{}}).eq("workspace_id",member.workspace_id).eq("provider",provider);
 await admin.from("audit_logs").insert({workspace_id:member.workspace_id,actor_id:user.id,action:"credential_removed",resource_type:"integration_credential",metadata:{provider}});
 return NextResponse.json({ok:true});
}
