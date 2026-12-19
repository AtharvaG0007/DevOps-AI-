import { Router } from "express";
import { authenticate, membership } from "../middleware/auth.js";

export const dashboard = Router();
dashboard.use(authenticate, membership);

type Project = {
  id: string;
  name: string;
  repository_full_name: string | null;
  created_at: string;
  latest: { status: string; created_at: string }[];
};

dashboard.get("/", async (_req, res) => {
  const { supabase: sb, member, user } = res.locals;
  const workspaceId = member.workspace_id;
  const countInvestigations = () =>
    sb
      .from("investigations")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId);

  const results = await Promise.all([
    sb.from("workspaces").select("id,name").eq("id", workspaceId).maybeSingle(),
    sb
      .from("integrations")
      .select("provider,status")
      .eq("workspace_id", workspaceId),
    sb
      .from("investigations")
      .select("id,title,status,created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(5),
    // There are two project foreign keys. Use the composite key for tenant isolation.
    sb
      .from("projects")
      .select(
        "id,name,repository_full_name,created_at,latest:investigations!investigation_project_workspace(status,created_at)",
        { count: "exact" },
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(5)
      .order("created_at", { referencedTable: "latest", ascending: false })
      .limit(1, { referencedTable: "latest" }),
    countInvestigations(),
    countInvestigations().eq("status", "failed"),
    sb
      .from("notifications")
      .select("id,message,created_at,read_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(5),
    sb
      .from("audit_logs")
      .select("action,resource_type,resource_id,created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const [
    workspace,
    integrations,
    recent,
    projects,
    investigations,
    failed,
    notifications,
    activity,
  ] = results;
  if (
    results.some((result) => result.error) ||
    [projects, investigations, failed].some((result) => result.count == null)
  ) {
    return res
      .status(503)
      .json({ error: "Could not load dashboard data. Try again later." });
  }
  if (!workspace.data)
    return res.status(404).json({ error: "Workspace unavailable." });
  res.json({
    workspace: { ...workspace.data, role: member.role },
    user: { id: user.id, email: user.email },
    integrations: integrations.data,
    recentInvestigations: recent.data,
    projectCount: projects.count,
    investigationCount: investigations.count,
    failedCount: failed.count,
    recentProjects: projects.data.map(
      ({ latest, ...project }: Project) => project,
    ),
    projectHealth: projects.data.map(({ id, name, latest }: Project) => ({
      id,
      name,
      lastInvestigationStatus: latest[0]?.status ?? null,
      lastInvestigationAt: latest[0]?.created_at ?? null,
    })),
    notifications: notifications.data,
    recentActivity: activity.data,
  });
});
