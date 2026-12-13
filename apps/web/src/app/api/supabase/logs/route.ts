import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {decryptSecret} from "@/lib/encryption";
import {getSupabaseRecentLogs} from "@/lib/supabase-logs";
export async function GET(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id").eq("user_id",user.id).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace not found"},{status:404});
 const admin=createSupabaseAdminClient();const [{data:credential},{data:integration}]=await Promise.all([
  admin.from("integration_credentials").select("encrypted_value").eq("workspace_id",member.workspace_id).eq("provider","supabase_pat").maybeSingle(),
  admin.from("integrations").select("metadata").eq("workspace_id",member.workspace_id).eq("provider","supabase").maybeSingle()
 ]);
 const projectRef=integration?.metadata?.project_ref;if(!credential||typeof projectRef!=="string")return NextResponse.json({error:"Connect a Supabase access token and project reference in Settings."},{status:404});
 try{const logs=await getSupabaseRecentLogs(decryptSecret(credential.encrypted_value),projectRef,1);return NextResponse.json({logs});}
 catch{return NextResponse.json({error:"Unable to retrieve Supabase logs. Check the project reference and analytics_logs_read permission."},{status:502});}
}
