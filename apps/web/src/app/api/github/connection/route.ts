import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export async function DELETE(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 const admin=createSupabaseAdminClient();const {error}=await admin.from("integrations").update({status:"disconnected",external_account_id:null,metadata:{}}).eq("workspace_id",member.workspace_id).eq("provider","github");
 if(error)return NextResponse.json({error:"Could not disconnect GitHub."},{status:500});
 await admin.from("audit_logs").insert({workspace_id:member.workspace_id,actor_id:user.id,action:"integration_disconnected",resource_type:"integration",metadata:{provider:"github"}});
 return NextResponse.json({ok:true,note:"The DevOps AI connection was removed. Uninstall the GitHub App from GitHub settings to revoke its repository permissions entirely."});
}
