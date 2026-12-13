import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
export async function POST(request: Request) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email || email.length > 254) return NextResponse.redirect(new URL("/login?error=invalid_email", request.url), 303);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: new URL("/auth/confirm", request.url).toString(), shouldCreateUser: true }
  });
  if (error) return NextResponse.redirect(new URL("/login?error=send_failed", request.url), 303);
  return NextResponse.redirect(new URL("/login?message=check_email", request.url), 303);
}
