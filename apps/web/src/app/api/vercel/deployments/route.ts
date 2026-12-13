import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {decryptSecret} from "@/lib/encryption";
import {getVercelDeployments} from "@/lib/vercel";
export async function GET(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id").eq("user_id",user.id).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace not found"},{status:404});
 const admin=createSupabaseAdminClient();const [{data:credential},{data:integration}]=await Promise.all([admin.from("integration_credentials").select("encrypted_value").eq("workspace_id",member.workspace_id).eq("provider","vercel_token").maybeSingle(),admin.from("integrations").select("metadata").eq("workspace_id",member.workspace_id).eq("provider","vercel").maybeSingle()]);
 if(!credential)return NextResponse.json({error:"Vercel is not connected."},{status:404});
 try{const token=decryptSecret(credential.encrypted_value);const deployments=await getVercelDeployments(token,10,typeof integration?.metadata?.team_id==="string"?integration.metadata.team_id:undefined);return NextResponse.json({deployments:deployments.map(d=>({id:d.uid,name:d.name,state:d.state,createdAt:d.createdAt,url:d.url,commitSha:d.meta?.githubCommitSha,commitMessage:d.meta?.githubCommitMessage,branch:d.meta?.githubCommitRef}))});}
 catch{return NextResponse.json({error:"Unable to retrieve Vercel deployments. Check the token permissions."},{status:502});}
}
