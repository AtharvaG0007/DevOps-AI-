import { NextResponse,type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
export async function GET(request:NextRequest){
 const tokenHash=request.nextUrl.searchParams.get("token_hash");
 const type=request.nextUrl.searchParams.get("type") as "email"|"magiclink"|null;
 const code=request.nextUrl.searchParams.get("code");
 const supabase=await createSupabaseServerClient();
 const result=code?await supabase.auth.exchangeCodeForSession(code):tokenHash&&type?await supabase.auth.verifyOtp({token_hash:tokenHash,type}):{error:new Error("Missing confirmation code.")};
 if(result.error)return NextResponse.redirect(new URL("/login?error=verification_failed",request.url));
 return NextResponse.redirect(new URL("/dashboard",request.url));
}
