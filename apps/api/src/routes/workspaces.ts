import { Router, type Response } from "express";
import { z } from "zod";
import { adminRole, authenticate, membership } from "../middleware/auth.js";

export const workspaces = Router();
workspaces.use(authenticate);

const workspaceName = z.strictObject({
  name: z.string().trim().min(1).max(80),
});
const profile = z.strictObject({
  display_name: z.string().trim().min(1).max(80),
});
const member = z.strictObject({
  user_id: z.uuid(),
  role: z.enum(["member", "admin"]),
});

function unavailable(res: Response) {
  return res.status(503).json({ error: "Could not access workspace data." });
}

function membershipResult(res: Response, error: { code: string } | null) {
  if (!error) return res.json({ ok: true });
  if (error.code === "42501")
    return res.status(403).json({ error: "Member change not permitted." });
  if (error.code === "P0002")
    return res.status(404).json({ error: "User or membership unavailable." });
  return unavailable(res);
}

// Users without a membership still need to see their account and create a workspace.
workspaces.get("/", async (_req, res) => {
  const { supabase, user } = res.locals;
  const [memberships, account] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role,workspaces(id,name)")
      .eq("user_id", user.id)
      .order("created_at")
      .order("workspace_id"),
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .maybeSingle(),
  ]);
  if (memberships.error || account.error) return unavailable(res);
  type Row = { role: string; workspaces: { id: string; name: string } };
  res.json({
    user: { id: user.id, email: user.email },
    profile: account.data,
    workspaces: memberships.data.map((row: Row) => ({
      ...row.workspaces,
      role: row.role,
    })),
  });
});

workspaces.post("/", async (req, res) => {
  const parsed = workspaceName.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "Invalid workspace name." });
  const { name } = parsed.data;
  const { data, error } = await res.locals.supabase.rpc("create_workspace", {
    p_name: name,
  });
  if (error || !data) return unavailable(res);
  res.status(201).json({ workspace: { id: data, name, role: "owner" } });
});

workspaces.patch("/profile", async (req, res) => {
  const parsed = profile.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "Invalid display name." });
  const { data, error } = await res.locals.supabase
    .from("profiles")
    .update(parsed.data)
    .eq("id", res.locals.user.id)
    .select("display_name")
    .single();
  if (error || !data) return unavailable(res);
  res.json({ profile: data });
});

workspaces.patch("/", membership, adminRole, async (req, res) => {
  const parsed = workspaceName.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "Invalid workspace name." });
  const { data, error } = await res.locals.supabase
    .from("workspaces")
    .update(parsed.data)
    .eq("id", res.locals.member.workspace_id)
    .select("id,name")
    .single();
  if (error || !data) return unavailable(res);
  res.json({ workspace: data });
});

workspaces.get("/members", membership, async (req, res) => {
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .safeParse(req.query.page ?? 1);
  if (!page.success) return res.status(400).json({ error: "Invalid page." });
  const start = (page.data - 1) * 50;
  const { admin, member } = res.locals;
  // The service client is needed because personal profiles are private under RLS.
  const { data, error, count } = await admin
    .from("workspace_members")
    .select("user_id,role", { count: "exact" })
    .eq("workspace_id", member.workspace_id)
    .order("created_at")
    .order("user_id")
    .range(start, start + 49);
  if (error) return unavailable(res);
  if (!data.length) return res.json({ members: [], count });
  type Member = { user_id: string; role: string };
  const names = await admin
    .from("profiles")
    .select("id,display_name")
    .in(
      "id",
      data.map((m: Member) => m.user_id),
    );
  if (names.error) return unavailable(res);
  const byId = new Map(
    names.data.map((p: { id: string; display_name: string }) => [
      p.id,
      p.display_name,
    ]),
  );
  res.json({
    count,
    members: data.map((m: Member) => ({
      ...m,
      display_name: byId.get(m.user_id) ?? null,
    })),
  });
});

workspaces.post("/members", membership, adminRole, async (req, res) => {
  const parsed = member.safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json({ error: "Expected a user UUID and admin or member role." });
  const { error } = await res.locals.supabase.rpc("set_workspace_member", {
    target_workspace: res.locals.member.workspace_id,
    target_user: parsed.data.user_id,
    new_role: parsed.data.role,
  });
  return membershipResult(res, error);
});

workspaces.delete("/members/:id", membership, adminRole, async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success)
    return res.status(400).json({ error: "Invalid user ID." });
  const { error } = await res.locals.supabase.rpc("remove_workspace_member", {
    target_workspace: res.locals.member.workspace_id,
    target_user: req.params.id,
  });
  return membershipResult(res, error);
});
