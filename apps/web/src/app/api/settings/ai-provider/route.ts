import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {encryptSecret} from "@/lib/encryption";
const providers=["openai","anthropic","google"] as const;
export async function POST(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await request.json().catch(()=>null) as {provider?:string;apiKey?:string}|null;
 if(!body||!providers.includes(body.provider as typeof providers[number])||typeof body.apiKey!=="string"||body.apiKey.length<12||body.apiKey.length>500) return NextResponse.json({error:"Provide a supported provider and a valid API key."},{status:400});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();
 if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 try{const admin=createSupabaseAdminClient();const {error}=await admin.from("integration_credentials").upsert({workspace_id:member.workspace_id,provider:`ai_${body.provider}`,encrypted_value:encryptSecret(body.apiKey),key_version:1},{onConflict:"workspace_id,provider"});if(error)throw error;await admin.from("audit_logs").insert({workspace_id:member.workspace_id,actor_id:user.id,action:"ai_provider_key_updated",resource_type:"integration_credential",metadata:{provider:body.provider}});return NextResponse.json({ok:true,provider:body.provider});}catch{return NextResponse.json({error:"Unable to securely save provider credentials. Check server encryption configuration."},{status:500});}
}
