import Link from "next/link";
import {redirect} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getInstallationToken} from "@/lib/github/app";
import {ProjectBrowser} from "./project-browser";
export const dynamic="force-dynamic";
type Repo={id:number;full_name:string;private:boolean;default_branch:string;html_url:string};
export default async function ProjectsPage(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).limit(1).maybeSingle();if(!member)redirect("/login");
 if(!["owner","admin"].includes(member.role))redirect("/dashboard");
 const [{data:projects},{data:integration}]=await Promise.all([
  supabase.from("projects").select("id,name,repository_full_name,default_branch").eq("workspace_id",member.workspace_id),
  supabase.from("integrations").select("external_account_id").eq("workspace_id",member.workspace_id).eq("provider","github").eq("status","connected").maybeSingle()
 ]);
 let repositories:Repo[]=[];let initialError="";
 if(integration?.external_account_id){try{const token=await getInstallationToken(integration.external_account_id);const response=await fetch("https://api.github.com/installation/repositories?per_page=100",{headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},cache:"no-store"});if(!response.ok)throw new Error("GitHub returned an error while listing repositories.");const body=await response.json();repositories=(body.repositories??[]).map((r:Repo)=>({id:r.id,full_name:r.full_name,private:r.private,default_branch:r.default_branch,html_url:r.html_url}));}catch{initialError="Could not load GitHub repositories. Check the GitHub App permissions and installation.";}}
 else initialError="Connect the GitHub App from your workspace dashboard to browse repositories.";
 return <main style={{minHeight:"100vh",background:"#090b0f",color:"#edf2f7",padding:32,fontFamily:"Inter,system-ui,sans-serif"}}><div style={{maxWidth:950,margin:"0 auto"}}><Link href="/dashboard" style={{display:"inline-flex",alignItems:"center",gap:8,color:"#a3e635",fontSize:12}}><ArrowLeft size={14}/> Workspace</Link><div style={{margin:"28px 0"}}><div style={{fontSize:10,color:"#a3e635",letterSpacing:1.2,fontWeight:700}}>PROJECTS</div><h1 style={{fontSize:30,letterSpacing:-1,margin:"8px 0"}}>Connect a repository</h1><p style={{fontSize:12,color:"#8793a3"}}>Choose a repository authorised for your GitHub App installation.</p></div><ProjectBrowser initialRepos={repositories} initialProjects={projects??[]} initialError={initialError}/></div></main>;
}
