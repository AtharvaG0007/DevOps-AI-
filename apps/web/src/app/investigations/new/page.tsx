import Link from "next/link";
import {redirect} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {InvestigationForm} from "./investigation-form";
export const dynamic="force-dynamic";
export default async function NewInvestigationPage(){const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)redirect("/login");return <main style={{minHeight:"100vh",background:"#090b0f",color:"#edf2f7",padding:32,fontFamily:"Inter,system-ui,sans-serif"}}><div style={{maxWidth:850,margin:"0 auto"}}><Link href="/dashboard" style={{display:"inline-flex",alignItems:"center",gap:8,color:"#a3e635",fontSize:12}}><ArrowLeft size={14}/> Workspace</Link><div style={{margin:"28px 0"}}><div style={{fontSize:10,color:"#a3e635",letterSpacing:1.2,fontWeight:700}}>AI INVESTIGATOR</div><h1 style={{fontSize:30,letterSpacing:-1,margin:"8px 0"}}>Investigate an issue</h1><p style={{fontSize:12,color:"#8793a3"}}>Ask a specific question. DevOps AI will gather connected evidence and return a diagnosis with verification steps.</p></div><InvestigationForm/></div></main>}
