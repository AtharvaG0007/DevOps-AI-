import { Router } from "express";
import { z } from "zod";
import { authenticate, membership, adminRole } from "../middleware/auth.js";
import { installationToken } from "../lib/integrations.js";

export const projects = Router();
projects.use(authenticate, membership);
const fields =
  "id,name,repository_full_name,default_branch,created_at,archived_at,vercel_project_id,supabase_project_ref";
const page = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});
const name = z.string().trim().min(1).max(120);
const repository = z
  .string()
  .max(150)
  .regex(/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/)
  .refine((x) => ![".", ".."].includes(x.split("/")[1]));
const create = z
  .object({
    name: name.optional(),
    repositoryFullName: repository.optional(),
    defaultBranch: z.string().max(255).optional(),
  })
  .strict()
  .refine((x) => x.name || x.repositoryFullName);
const patch = z
  .object({
    name,
    archived: z.boolean(),
    vercelProjectId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,128}$/)
      .nullable(),
    supabaseProjectRef: z
      .string()
      .regex(/^[a-z0-9]{8,40}$/)
      .nullable(),
    repositoryFullName: repository,
  })
  .partial()
  .strict()
  .refine((x) => Object.keys(x).length > 0);

projects.get("/", async (req, res) => {
  const input = page
    .extend({ archived: z.enum(["true", "false"]).default("false") })
    .safeParse(req.query);
  if (!input.success)
    return res
      .status(400)
      .json({ error: "Invalid pagination or archive filter." });
  const { limit, offset, archived } = input.data;
  const query = res.locals.supabase
    .from("projects")
    .select(fields, { count: "exact" })
    .eq("workspace_id", res.locals.member.workspace_id);
  if (archived === "true") query.not("archived_at", "is", null);
  else query.is("archived_at", null);
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + limit - 1);
  if (error) return res.status(503).json({ error: "Could not load projects." });
  res.json({ projects: data, total: count, limit, offset });
});

projects.get("/:id", async (req, res) => {
  const input = page.safeParse(req.query);
  if (!z.uuid().safeParse(req.params.id).success || !input.success)
    return res.status(400).json({ error: "Invalid project or pagination." });
  const { limit, offset } = input.data;
  const sb = res.locals.supabase,
    wid = res.locals.member.workspace_id;
  const [record, history] = await Promise.all([
    sb
      .from("projects")
      .select(fields)
      .eq("workspace_id", wid)
      .eq("id", req.params.id)
      .maybeSingle(),
    sb
      .from("investigations")
      .select("id,title,status,created_at,completed_at")
      .eq("workspace_id", wid)
      .eq("project_id", req.params.id)
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + limit - 1),
  ]);
  if (record.error || history.error)
    return res.status(503).json({ error: "Could not load project history." });
  if (!record.data)
    return res.status(404).json({ error: "Project not found." });
  res.json({ project: record.data, investigations: history.data });
});

async function verifyRepo(
  sb: import("@supabase/supabase-js").SupabaseClient,
  wid: string,
  fullName: string,
) {
  const { data, error } = await sb
    .from("integrations")
    .select("external_account_id")
    .eq("workspace_id", wid)
    .eq("provider", "github")
    .eq("status", "connected")
    .maybeSingle();
  if (error) throw Error("Lookup failed");
  if (!data?.external_account_id) return null;
  const token = await installationToken(data.external_account_id);
  const response = await fetch("https://api.github.com/repos/" + fullName, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
    },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if ([403, 404].includes(response.status)) return null;
  if (!response.ok) throw Error("Repository unavailable");
  return z
    .object({
      name,
      full_name: repository,
      default_branch: z.string().min(1).max(255),
    })
    .parse(await response.json());
}
projects.post("/", adminRole, async (req, res) => {
  const input = create.safeParse(req.body);
  if (!input.success)
    return res
      .status(400)
      .json({ error: "Provide a project name or GitHub owner/repository." });
  const wid = res.locals.member.workspace_id;
  let remote;
  if (input.data.repositoryFullName) {
    try {
      remote = await verifyRepo(
        res.locals.supabase,
        wid,
        input.data.repositoryFullName,
      );
    } catch {
      return res
        .status(502)
        .json({ error: "Could not verify repository access." });
    }
    if (!remote)
      return res
        .status(403)
        .json({ error: "Connect GitHub and authorize this repository." });
    const existing = await res.locals.supabase
      .from("projects")
      .select(fields)
      .eq("workspace_id", wid)
      .eq("repository_full_name", remote.full_name)
      .maybeSingle();
    if (existing.error)
      return res
        .status(503)
        .json({ error: "Could not check existing projects." });
    if (existing.data) return res.json({ project: existing.data });
  }
  const { data, error } = await res.locals.admin
    .from("projects")
    .insert({
      workspace_id: wid,
      name: input.data.name ?? remote?.name,
      repository_full_name: remote?.full_name,
      default_branch: remote?.default_branch,
    })
    .select(fields)
    .single();
  if (error)
    return res
      .status(error.code === "23505" ? 409 : 503)
      .json({ error: "Could not create project." });
  res.status(201).json({ project: data });
});
projects.patch("/:id", adminRole, async (req, res) => {
  const input = patch.safeParse(req.body);
  if (!input.success || !z.uuid().safeParse(req.params.id).success)
    return res.status(400).json({ error: "Invalid project update." });
  const wid = res.locals.member.workspace_id;
  const {
    name,
    archived,
    vercelProjectId,
    supabaseProjectRef,
    repositoryFullName,
  } = input.data;
  let remote;
  if (repositoryFullName) {
    try {
      remote = await verifyRepo(res.locals.supabase, wid, repositoryFullName);
    } catch {
      return res
        .status(502)
        .json({ error: "Could not verify repository access." });
    }
    if (!remote)
      return res.status(403).json({ error: "Repository not authorized." });
  }
  const values = {
    name,
    archived_at:
      archived === undefined
        ? undefined
        : archived
          ? new Date().toISOString()
          : null,
    vercel_project_id: vercelProjectId,
    supabase_project_ref: supabaseProjectRef,
    repository_full_name: remote?.full_name,
    default_branch: remote?.default_branch,
  };
  const { data, error } = await res.locals.admin
    .from("projects")
    .update(values)
    .eq("workspace_id", wid)
    .eq("id", req.params.id)
    .select(fields)
    .maybeSingle();
  if (error)
    return res
      .status(error.code === "23505" ? 409 : 503)
      .json({ error: "Could not update project." });
  if (!data) return res.status(404).json({ error: "Project not found." });
  res.json({ project: data });
});
