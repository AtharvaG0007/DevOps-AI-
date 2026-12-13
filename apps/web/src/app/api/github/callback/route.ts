import { NextRequest,NextResponse } from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export async function GET(request:NextRequest){
 const installationId=request.nextUrl.searchParams.get("installation_id");
 const state=request.nextUrl.searchParams.get("state");
 const expected=request.cookies.get("github_install_state")?.value;
 if(!installationId||!state||!expected||state!==expected)return NextResponse.redirect(new URL("/dashboard?integration_error=invalid_state",request.url));
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.redirect(new URL("/login",request.url));
 const {data:member}=await supabase.from("workspace_members").select("workspace_id").eq("user_id",user.id).eq("role","owner").limit(1).maybeSingle();
 if(!member)return NextResponse.redirect(new URL("/dashboard?integration_error=workspace_not_found",request.url));
 const {error}=await supabase.from("integrations").upsert({workspace_id:member.workspace_id,provider:"github",status:"connected",external_account_id:installationId,metadata:{installation_id:installationId}},{onConflict:"workspace_id,provider"});
 if(error)return NextResponse.redirect(new URL("/dashboard?integration_error=save_failed",request.url));
 const response=NextResponse.redirect(new URL("/dashboard?integration=github_connected",request.url));
 response.cookies.delete("github_install_state");
 return response;
}
