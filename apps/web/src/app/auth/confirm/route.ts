import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type") as "email" | "magiclink" | null;
  if (!tokenHash || !type) return NextResponse.redirect(new URL("/login?error=invalid_link", request.url));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) return NextResponse.redirect(new URL("/login?error=verification_failed", request.url));
  return NextResponse.redirect(new URL("/", request.url));
}
