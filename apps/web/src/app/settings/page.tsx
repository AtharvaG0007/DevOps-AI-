import Link from "next/link";
import {redirect} from "next/navigation";
import {ArrowLeft,ShieldCheck} from "lucide-react";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {SettingsForm} from "./settings-form";
export const dynamic="force-dynamic";
export default async function SettingsPage(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).limit(1).maybeSingle();if(!member)redirect("/login");
 if(!["owner","admin"].includes(member.role))redirect("/dashboard");
 const admin=createSupabaseAdminClient();
 const [{data:integrations},{data:tokens},{data:credentials}]=await Promise.all([supabase.from("integrations").select("provider,status").eq("workspace_id",member.workspace_id),admin.from("api_tokens").select("id,name,created_at,last_used_at,expires_at,revoked_at").eq("workspace_id",member.workspace_id).order("created_at",{ascending:false}),admin.from("integration_credentials").select("provider").eq("workspace_id",member.workspace_id)]);
 return <main style={{minHeight:"100vh",background:"#090b0f",color:"#edf2f7",padding:32,fontFamily:"Inter,system-ui,sans-serif"}}><div style={{maxWidth:820,margin:"0 auto"}}><Link href="/dashboard" style={{display:"inline-flex",gap:8,alignItems:"center",color:"#a3e635",fontSize:12}}><ArrowLeft size={14}/> Back to workspace</Link><div style={{margin:"28px 0"}}><div style={{fontSize:10,letterSpacing:1.2,color:"#a3e635",fontWeight:700}}>WORKSPACE SETTINGS</div><h1 style={{fontSize:30,letterSpacing:-1,margin:"8px 0"}}>Connections & AI</h1><p style={{fontSize:12,color:"#8793a3"}}>Manage the credentials DevOps AI uses to retrieve diagnostics and run investigations.</p></div><div style={{display:"flex",gap:10,alignItems:"flex-start",padding:15,border:"1px solid #35412a",borderRadius:9,background:"#121810",marginBottom:20}}><ShieldCheck color="#a3e635" size={19}/><p style={{fontSize:11,color:"#aab6a4",lineHeight:1.7,margin:0}}>Credentials are encrypted on the server before storage. Use least-privilege tokens wherever available. Do not share secrets in support messages.</p></div><SettingsForm integrations={integrations??[]} initialTokens={tokens??[]} credentialProviders={(credentials??[]).map(c=>c.provider)}/></div></main>;
}
