import { Router } from "express";
import { z } from "zod";
import { authenticate, membership } from "../middleware/auth.js";
import { redact } from "../lib/integrations.js";

export const investigations = Router();
investigations.use(authenticate, membership);

const kinds = z.enum([
  "deployment",
  "build",
  "runtime",
  "repository",
  "configuration",
  "database",
]);
const list = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  projectId: z.uuid().optional(),
  status: z.enum(["queued", "running", "completed", "failed"]).optional(),
});
const fields =
  "id,title,status,summary,confidence,provider,model,created_at,completed_at,project_id,kind,resolved_at,failure_reason";

investigations.get("/", async (req, res) => {
  const params = list.safeParse(req.query);
  if (!params.success)
    return res.status(400).json({ error: "Invalid investigation filter." });
  const { projectId, status, limit, offset } = params.data;
  const query = res.locals.supabase
    .from("investigations")
    .select(fields)
    .eq("workspace_id", res.locals.member.workspace_id);
  if (projectId) query.eq("project_id", projectId);
  if (status) query.eq("status", status);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + limit - 1);
  if (error)
    return res.status(503).json({ error: "Could not load investigations." });
  res.json({ investigations: data, limit, offset });
});

investigations.post("/", async (req, res) => {
  const input = z
    .strictObject({
      kind: kinds,
      question: z.string().trim().min(8).max(2000),
      projectId: z.uuid(),
    })
    .safeParse(req.body);
  if (!input.success)
    return res
      .status(400)
      .json({
        error:
          "Select a project and type. Describe the issue in 8–2,000 characters.",
      });
  const { question, projectId, kind } = input.data;
  const { data, error } = await res.locals.admin.rpc("enqueue_investigation", {
    p_workspace: res.locals.member.workspace_id,
    p_user: res.locals.user.id,
    p_project: projectId,
    p_kind: kind,
    p_question: redact(question),
  });
  if (error?.code === "P1001")
    return res.status(404).json({ error: "Project unavailable." });
  if (error?.code === "P1002")
    return res
      .status(429)
      .json({ error: "Five investigations per minute allowed per workspace." });
  if (error?.code === "P1003")
    return res
      .status(409)
      .json({ error: "Connect an OpenAI key in Settings first." });
  if (error || !data)
    return res.status(503).json({ error: "Unable to queue investigation." });
  res.status(202).json({ id: data, status: "queued" });
});

investigations.use("/:id", (req, res, next) => {
  if (!z.uuid().safeParse(req.params.id).success)
    return res.status(404).json({ error: "Investigation not found." });
  next();
});

investigations.get("/:id", async (req, res) => {
  const sb = res.locals.supabase;
  const { data: investigation, error } = await sb
    .from("investigations")
    .select(fields + ",question,feedback")
    .eq("workspace_id", res.locals.member.workspace_id)
    .eq("id", req.params.id)
    .maybeSingle();
  if (error)
    return res.status(503).json({ error: "Unable to load investigation." });
  if (!investigation)
    return res.status(404).json({ error: "Investigation not found." });
  const results = await Promise.all([
    sb
      .from("diagnoses")
      .select(
        "likely_cause,confidence,explanation,recommended_steps,requires_verification",
      )
      .eq("investigation_id", investigation.id)
      .maybeSingle(),
    sb
      .from("investigation_evidence")
      .select("id,source,label,excerpt,source_url,collected_at")
      .eq("investigation_id", investigation.id)
      .order("collected_at"),
    sb
      .from("investigation_events")
      .select("id,event,created_at")
      .eq("investigation_id", investigation.id)
      .order("created_at"),
    sb
      .from("investigation_findings")
      .select(
        "evidence_ids,probable_cause,interpretation,confidence,actions,limitations",
      )
      .eq("investigation_id", investigation.id)
      .maybeSingle(),
  ]);
  if (results.some((r) => r.error))
    return res
      .status(503)
      .json({ error: "Unable to retrieve investigation details." });
  const [diagnosis, evidence, events, finding] = results.map((r) => r.data);
  res.json({ investigation, diagnosis, evidence, events, finding });
});

investigations.patch("/:id", async (req, res) => {
  const input = z
    .strictObject({
      feedback: z.string().trim().min(1).max(1000).optional(),
      resolved: z.boolean().optional(),
    })
    .refine((d) => d.feedback !== undefined || d.resolved !== undefined)
    .safeParse(req.body);
  if (!input.success)
    return res
      .status(400)
      .json({ error: "Provide feedback or resolution status." });
  const { feedback, resolved } = input.data;
  const { data, error } = await res.locals.admin
    .from("investigations")
    .update({
      ...(feedback !== undefined && { feedback: redact(feedback) }),
      ...(resolved !== undefined && {
        resolved_at: resolved ? new Date().toISOString() : null,
      }),
    })
    .eq("id", req.params.id)
    .eq("workspace_id", res.locals.member.workspace_id)
    .eq("status", "completed")
    .select("id,feedback,resolved_at")
    .maybeSingle();
  if (error) return res.status(503).json({ error: "Unable to save feedback." });
  if (!data)
    return res
      .status(404)
      .json({ error: "Completed investigation not found." });
  res.json({ investigation: data });
});
