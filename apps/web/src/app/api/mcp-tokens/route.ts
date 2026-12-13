import {createHash,randomBytes} from "node:crypto";
import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
export async function POST(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 const body=await request.json().catch(()=>({})) as {name?:unknown};const rawName=typeof body.name==="string"?body.name:"MCP client";const name=rawName.trim().slice(0,60)||"MCP client";
 const admin=createSupabaseAdminClient();
 const {count}=await admin.from("api_tokens").select("id",{count:"exact",head:true}).eq("workspace_id",member.workspace_id).is("revoked_at",null);
 if((count??0)>=10)return NextResponse.json({error:"A workspace can have at most 10 active MCP tokens."},{status:409});
 const token=`devai_${randomBytes(32).toString("base64url")}`;const tokenHash=createHash("sha256").update(token).digest("hex");
 const expiresAt=new Date(Date.now()+90*24*60*60*1000).toISOString();
 const {error}=await admin.from("api_tokens").insert({workspace_id:member.workspace_id,name,token_hash:tokenHash,expires_at:expiresAt});
 if(error)return NextResponse.json({error:"Could not create an MCP token."},{status:500});
 return NextResponse.json({token,warning:"Copy this token now. It will not be shown again."});
}
export async function GET(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 const admin=createSupabaseAdminClient();const {data,error}=await admin.from("api_tokens").select("id,name,last_used_at,expires_at,revoked_at,created_at").eq("workspace_id",member.workspace_id).order("created_at",{ascending:false});
 if(error)return NextResponse.json({error:"Could not list MCP tokens."},{status:500});return NextResponse.json({tokens:data});
}

export async function DELETE(request:Request){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id,role").eq("user_id",user.id).in("role",["owner","admin"]).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace administrator access required."},{status:403});
 const id=new URL(request.url).searchParams.get("id");if(!id)return NextResponse.json({error:"Token ID required."},{status:400});
 const admin=createSupabaseAdminClient();const {error}=await admin.from("api_tokens").update({revoked_at:new Date().toISOString()}).eq("id",id).eq("workspace_id",member.workspace_id).is("revoked_at",null);
 if(error)return NextResponse.json({error:"Could not revoke token."},{status:500});return NextResponse.json({ok:true});
}
