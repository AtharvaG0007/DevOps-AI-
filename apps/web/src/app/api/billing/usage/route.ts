import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getPlan} from "@/lib/billing/plans";
export async function GET(){
 const supabase=await createSupabaseServerClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {data:member}=await supabase.from("workspace_members").select("workspace_id").eq("user_id",user.id).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace not found"},{status:404});
 const admin=createSupabaseAdminClient();const [{data:subscription},{count}]=await Promise.all([
  admin.from("subscriptions").select("plan_key,status,current_period_end").eq("workspace_id",member.workspace_id).maybeSingle(),
  admin.from("usage_records").select("id",{count:"exact",head:true}).eq("workspace_id",member.workspace_id).eq("event_type","investigation_started").gte("created_at",new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString())
 ]);
 const planKey=subscription?.plan_key??"free";const plan=getPlan(planKey);
 return NextResponse.json({planKey,plan,status:subscription?.status??"active",used:count??0,remaining:Math.max(0,plan.monthlyInvestigations-(count??0)),periodEnd:subscription?.current_period_end??null});
}
