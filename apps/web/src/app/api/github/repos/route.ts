import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getInstallationToken } from "@/lib/github/app";
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: membership, error: memberError } = await supabase.from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (memberError || !membership) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const { data: integration, error } = await supabase.from("integrations").select("external_account_id").eq("workspace_id", membership.workspace_id).eq("provider", "github").eq("status", "connected").maybeSingle();
  if (error || !integration?.external_account_id) return NextResponse.json({ error: "GitHub is not connected." }, { status: 404 });
  try {
    const token = await getInstallationToken(integration.external_account_id);
    const response = await fetch("https://api.github.com/installation/repositories?per_page=100", { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, cache: "no-store" });
    if (!response.ok) return NextResponse.json({ error: "GitHub repository request failed." }, { status: response.status });
    const payload = await response.json();
    return NextResponse.json({ repositories: (payload.repositories ?? []).map((r: { id: number; full_name: string; private: boolean; default_branch: string; html_url: string }) => ({ id: r.id, full_name: r.full_name, private: r.private, default_branch: r.default_branch, html_url: r.html_url })) });
  } catch {
    return NextResponse.json({ error: "Unable to access GitHub. Check the GitHub App configuration." }, { status: 502 });
  }
}
