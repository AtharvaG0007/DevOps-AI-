import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getInstallationToken} from "@/lib/github/app";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getPlan} from "@/lib/billing/plans";
export async function GET(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id").eq("user_id",user.id).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace not found"},{status:404});
 const {data,error}=await supabase.from("projects").select("id,name,repository_full_name,default_branch,created_at").eq("workspace_id",member.workspace_id).order("created_at",{ascending:false});
 if(error)return NextResponse.json({error:"Could not load projects."},{status:500});return NextResponse.json({projects:data??[]});
}
export async function POST(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await request.json().catch(()=>null) as {repositoryFullName?:string;defaultBranch?:string}|null;
 const fullName=body?.repositoryFullName??"";if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName))return NextResponse.json({error:"Invalid repository name."},{status:400});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 const {data:existing}=await supabase.from("projects").select("id,name,repository_full_name,default_branch").eq("workspace_id",member.workspace_id).eq("repository_full_name",fullName).maybeSingle();
 if(existing)return NextResponse.json({project:existing});
 const admin=createSupabaseAdminClient();
 const {data:subscription}=await admin.from("subscriptions").select("plan_key").eq("workspace_id",member.workspace_id).maybeSingle();
 const plan=getPlan(subscription?.plan_key??"free");
 const {count:projectCount}=await admin.from("projects").select("id",{count:"exact",head:true}).eq("workspace_id",member.workspace_id);
 if((projectCount??0)>=plan.projects)return NextResponse.json({error:"Project limit reached for the "+plan.name+" plan."},{status:402});
 const {data:integration}=await supabase.from("integrations").select("external_account_id").eq("workspace_id",member.workspace_id).eq("provider","github").eq("status","connected").maybeSingle();if(!integration?.external_account_id)return NextResponse.json({error:"Connect GitHub first."},{status:400});
 try{const token=await getInstallationToken(integration.external_account_id);const [owner,repo]=fullName.split("/");const response=await fetch("https://api.github.com/repos/"+encodeURIComponent(owner)+"/"+encodeURIComponent(repo),{headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},cache:"no-store"});if(!response.ok)return NextResponse.json({error:"Repository is not accessible through this GitHub App installation."},{status:403});const remote=await response.json();const {data,error}=await supabase.from("projects").upsert({workspace_id:member.workspace_id,name:remote.name,repository_full_name:remote.full_name,default_branch:remote.default_branch??body?.defaultBranch??"main"},{onConflict:"workspace_id,repository_full_name"}).select("id,name,repository_full_name,default_branch").single();if(error||!data)return NextResponse.json({error:"Could not save project."},{status:500});return NextResponse.json({project:data});}catch{return NextResponse.json({error:"Could not verify repository access."},{status:502});}
}
