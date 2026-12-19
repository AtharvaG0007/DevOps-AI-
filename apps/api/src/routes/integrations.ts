import { Router, type Request, type Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { authenticate, membership, adminRole } from "../middleware/auth.js";
import { decrypt, encrypt, sha256 } from "../lib/crypto.js";
import {
  installationToken,
  supabaseLogs,
  vercelDeployments,
  redact,
  vercelProjects,
  vercelDetails,
  vercelEvents,
  supabaseProjects,
  verifyOpenAI,
} from "../lib/integrations.js";
import { adminClient } from "../lib/supabase.js";
import {
  createInstallState,
  readInstallState,
  verifyInstall,
  githubGet,
} from "../lib/github.js";

export const integrations = Router();
integrations.use(authenticate, membership);

const pageNumber = z.coerce.number().int().min(1).max(10000).default(1);
function requireSuccess<T extends { error: unknown }>(result: T) {
  if (result.error) throw new Error("Integration data unavailable.");
  return result;
}
async function audit(
  res: Response,
  action: string,
  resource_type: string,
  metadata: Record<string, string> = {},
) {
  requireSuccess(
    await res.locals.admin.from("audit_logs").insert({
      workspace_id: res.locals.member.workspace_id,
      actor_id: res.locals.user.id,
      action,
      resource_type,
      metadata,
    }),
  );
}
async function githubId(res: Response) {
  const { data } = requireSuccess(
    await res.locals.admin
      .from("integrations")
      .select("external_account_id")
      .eq("workspace_id", res.locals.member.workspace_id)
      .eq("provider", "github")
      .eq("status", "connected")
      .maybeSingle(),
  );
  return data?.external_account_id as string | undefined;
}
const stateCookie = "github_install_state";
integrations.get("/github/install", adminRole, (_req, res) => {
  const {
    GITHUB_APP_SLUG: slug,
    GITHUB_OAUTH_STATE_SECRET: secret,
    GITHUB_APP_CLIENT_ID,
    GITHUB_APP_CLIENT_SECRET,
    GITHUB_APP_ID,
    GITHUB_APP_PRIVATE_KEY,
  } = process.env;
  if (
    !slug ||
    !secret ||
    !GITHUB_APP_CLIENT_ID ||
    !GITHUB_APP_CLIENT_SECRET ||
    !GITHUB_APP_ID ||
    !GITHUB_APP_PRIVATE_KEY
  )
    return res.status(503).json({
      error: "Configure GitHub App installation and user authorization first.",
    });
  const state = createInstallState(
    res.locals.member.workspace_id,
    res.locals.user.id,
    secret,
  );
  res.cookie(stateCookie, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600000,
  });
  res.set("Cache-Control", "no-store").json({
    url:
      "https://github.com/apps/" +
      encodeURIComponent(slug) +
      "/installations/new?state=" +
      state,
  });
});

export async function githubCallback(req: Request, res: Response) {
  const origin = (process.env.WEB_ORIGIN || "http://localhost:5173")
    .split(",")[0]
    .trim();
  const redirect = (query: string) =>
    res.redirect(new URL("/settings?" + query, origin).href);
  const state = readInstallState(
    req.query.state,
    req.cookies?.[stateCookie],
    process.env.GITHUB_OAUTH_STATE_SECRET ?? "",
  );
  if (!state) return redirect("integration_error=invalid_state");
  res.clearCookie(stateCookie);
  const input = z
    .object({
      installation_id: z.string().regex(/^[1-9][0-9]{0,19}$/),
      code: z.string().min(1).max(500),
    })
    .safeParse(req.query);
  if (!input.success)
    return redirect("integration_error=authorization_required");
  const { installation_id: id, code } = input.data;
  try {
    if (!(await verifyInstall(id, code)))
      return redirect("integration_error=permission_denied");
  } catch {
    return redirect("integration_error=verification_failed");
  }
  const db = adminClient();
  const { data } = requireSuccess(
    await db
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", state.workspace_id)
      .eq("user_id", state.user_id)
      .maybeSingle(),
  );
  if (!data || !["owner", "admin"].includes(data.role))
    return redirect("integration_error=workspace_denied");
  const { error } = await db.from("integrations").upsert(
    {
      workspace_id: state.workspace_id,
      provider: "github",
      status: "connected",
      external_account_id: id,
      metadata: { installation_id: id },
    },
    { onConflict: "workspace_id,provider" },
  );
  if (error) return redirect("integration_error=save_failed");
  requireSuccess(
    await db.from("audit_logs").insert({
      workspace_id: state.workspace_id,
      actor_id: state.user_id,
      action: "github_connected",
      resource_type: "integration",
    }),
  );
  return redirect("integration=github_connected");
}

integrations.delete("/github/connection", adminRole, async (_req, res) => {
  requireSuccess(
    await res.locals.admin
      .from("integrations")
      .update({
        status: "disconnected",
        external_account_id: null,
        metadata: {},
      })
      .eq("workspace_id", res.locals.member.workspace_id)
      .eq("provider", "github"),
  );
  await audit(res, "integration_disconnected", "integration", {
    provider: "github",
  });
  res.json({
    ok: true,
    note: "Uninstall the GitHub App in GitHub settings to revoke access.",
  });
});

const repoName = z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$/);
for (const kind of ["repos", "branches", "commits"] as const) {
  const path =
    kind === "repos" ? "/github/repos" : "/github/repos/:owner/:repo/" + kind;
  integrations.get(path, async (req, res) => {
    const page = pageNumber.safeParse(req.query.page);
    const repo = z
      .object({ owner: repoName, repo: repoName })
      .safeParse(req.params);
    if (!page.success || (kind !== "repos" && !repo.success))
      return res.status(400).json({ error: "Invalid repository or page." });
    const id = await githubId(res);
    if (!id) return res.status(404).json({ error: "GitHub is not connected." });
    try {
      const token = await installationToken(id),
        query = "?per_page=100&page=" + page.data;
      if (kind === "repos") {
        const { repositories } = await githubGet(
          "/installation/repositories" + query,
          token,
        );
        return res.json({
          repositories: repositories.map((r: any) => ({
            id: r.id,
            full_name: r.full_name,
            private: r.private,
            default_branch: r.default_branch,
            html_url: r.html_url,
          })),
        });
      }
      const rows = await githubGet(
        "/repos/" +
          repo.data!.owner +
          "/" +
          repo.data!.repo +
          "/" +
          kind +
          query,
        token,
      );
      res.json({
        [kind]: rows.map((r: any) =>
          kind === "branches"
            ? { name: r.name, sha: r.commit.sha, protected: r.protected }
            : {
                sha: r.sha,
                message: redact(r.commit.message),
                date: r.commit.author?.date,
              },
        ),
      });
    } catch {
      return res
        .status(502)
        .json({ error: "Unable to read GitHub. Check installation access." });
    }
  });
}

const keyNames = {
  vercel: "vercel_token",
  supabase: "supabase_pat",
  openai: "ai_openai",
};
const providerSchema = z.enum(["openai", "vercel", "supabase"]);
type Provider = z.infer<typeof providerSchema>;
const apiKey = z.string().trim().min(12).max(500);
const projectRef = z.string().regex(/^[a-z0-9]{15,25}$/);
const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/);
const credentialsSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("openai"), apiKey }),
  z.object({ provider: z.literal("supabase"), apiKey, projectRef }),
  z.object({
    provider: z.literal("vercel"),
    apiKey,
    teamId: idSchema.or(z.literal("")).optional(),
  }),
]);

async function credentials(res: Response, provider: Provider) {
  const db = res.locals.admin,
    w = res.locals.member.workspace_id;
  const { data } = requireSuccess(
    await db
      .from("integration_credentials")
      .select("encrypted_value")
      .eq("workspace_id", w)
      .eq("provider", keyNames[provider])
      .maybeSingle(),
  );
  if (!data) return null;
  if (provider === "openai") return { token: decrypt(data.encrypted_value) };
  const { data: i } = requireSuccess(
    await db
      .from("integrations")
      .select("metadata")
      .eq("workspace_id", w)
      .eq("provider", provider)
      .eq("status", "connected")
      .maybeSingle(),
  );
  if (!i) return null;
  return {
    token: decrypt(data.encrypted_value),
    team: i.metadata?.team_id ?? undefined,
    ref: i.metadata?.project_ref,
  };
}

async function probe(
  provider: Provider,
  token: string,
  team?: string,
  ref?: string,
) {
  if (provider === "openai") return verifyOpenAI(token);
  if (provider === "vercel") return vercelDeployments(token, 1, team);
  if (!ref || !(await supabaseProjects(token)).some((p) => p.id === ref))
    throw new Error("Invalid Supabase project.");
  return supabaseLogs(token, ref, 1);
}

integrations.get("/integrations/health", async (_req, res) => {
  const providers = await Promise.all(
    (["github", "openai", "vercel", "supabase"] as const).map(
      async (provider) => {
        try {
          if (provider === "github") {
            const id = await githubId(res);
            if (!id) return { provider, status: "disconnected" };
            await githubGet(
              "/installation/repositories?per_page=1",
              await installationToken(id),
            );
          } else {
            const c = await credentials(res, provider);
            if (!c) return { provider, status: "disconnected" };
            await probe(provider, c.token, c.team, c.ref);
          }
          return { provider, status: "verified" };
        } catch {
          return { provider, status: "unavailable" };
        }
      },
    ),
  );
  res.set("Cache-Control", "no-store").json({ providers });
});

integrations.post("/supabase/discover", adminRole, async (req, res) => {
  const key = apiKey.safeParse(req.body?.apiKey);
  if (!key.success)
    return res
      .status(400)
      .json({ error: "Provide a Supabase Management token." });
  try {
    res
      .set("Cache-Control", "no-store")
      .json({ projects: await supabaseProjects(key.data) });
  } catch {
    return res
      .status(502)
      .json({ error: "Could not list Supabase projects. Check permissions." });
  }
});
integrations.get("/supabase/projects", async (_req, res) => {
  const c = await credentials(res, "supabase");
  if (!c?.ref)
    return res.status(404).json({ error: "Connect a Supabase project first." });
  try {
    const projects = (await supabaseProjects(c.token)).filter(
      (p) => p.id === c.ref,
    );
    if (!projects.length)
      return res
        .status(403)
        .json({ error: "Project access is no longer available." });
    res.json({ projects });
  } catch {
    return res.status(502).json({ error: "Supabase projects unavailable." });
  }
});
integrations.get("/supabase/logs", async (_req, res) => {
  const c = await credentials(res, "supabase");
  if (!c?.ref)
    return res.status(404).json({ error: "Connect a Supabase project first." });
  try {
    res.json({ logs: await supabaseLogs(c.token, c.ref, 1) });
  } catch {
    return res.status(502).json({ error: "Unable to retrieve Supabase logs." });
  }
});

integrations.get("/vercel/projects", async (req, res) => {
  const until = z.coerce
    .number()
    .int()
    .positive()
    .optional()
    .safeParse(req.query.until);
  if (!until.success) return res.status(400).json({ error: "Invalid cursor." });
  const c = await credentials(res, "vercel");
  if (!c) return res.status(404).json({ error: "Vercel is not connected." });
  try {
    res.json(await vercelProjects(c.token, c.team, until.data));
  } catch {
    return res.status(502).json({ error: "Vercel projects unavailable." });
  }
});
integrations.get("/vercel/deployments", async (req, res) => {
  const input = z
    .object({
      projectId: idSchema.optional(),
      limit: z.coerce.number().int().min(1).max(20).default(10),
    })
    .safeParse(req.query);
  if (!input.success)
    return res.status(400).json({ error: "Invalid project or limit." });
  const c = await credentials(res, "vercel");
  if (!c) return res.status(404).json({ error: "Vercel is not connected." });
  try {
    const rows = await vercelDeployments(
      c.token,
      input.data.limit,
      c.team,
      input.data.projectId,
    );
    res.json({
      deployments: rows.map((d) => ({
        id: d.uid,
        name: d.name,
        state: d.state,
        createdAt: d.createdAt,
        url: d.url,
        projectId: d.projectId,
        commitSha: d.meta?.githubCommitSha,
        commitMessage: d.meta?.githubCommitMessage,
        branch: d.meta?.githubCommitRef,
      })),
    });
  } catch {
    return res
      .status(502)
      .json({ error: "Unable to retrieve Vercel deployments." });
  }
});
for (const mode of ["deployment", "events"]) {
  integrations.get(
    "/vercel/deployments/:id" + (mode === "events" ? "/events" : ""),
    async (req, res) => {
      const id = idSchema.safeParse(req.params.id);
      const project = idSchema.optional().safeParse(req.query.projectId);
      if (!id.success || !project.success)
        return res.status(400).json({ error: "Invalid deployment ID." });
      const c = await credentials(res, "vercel");
      if (!c)
        return res.status(404).json({ error: "Vercel is not connected." });
      try {
        const deployment = await vercelDetails(c.token, id.data, c.team);
        if (
          deployment.id !== id.data ||
          (project.data && deployment.projectId !== project.data)
        )
          return res.status(404).json({ error: "Deployment not found." });
        res.json(
          mode === "events"
            ? { events: await vercelEvents(c.token, id.data, c.team) }
            : { deployment },
        );
      } catch {
        return res
          .status(502)
          .json({ error: "Unable to retrieve deployment information." });
      }
    },
  );
}
async function saveCredential(
  res: Response,
  provider: Provider,
  encrypted: string | null,
  metadata: Record<string, unknown>,
) {
  const { error } = await res.locals.admin.rpc("save_provider_credential", {
    p_workspace: res.locals.member.workspace_id,
    p_user: res.locals.user.id,
    p_provider: provider,
    p_encrypted: encrypted,
    p_metadata: metadata,
  });
  if (error?.code === "42501")
    return res
      .status(403)
      .json({ error: "Workspace administrator access required." });
  if (error)
    return res.status(503).json({ error: "Unable to save provider settings." });
  res.json({ ok: true, provider });
}

integrations.post(
  ["/settings/credentials", "/settings/ai-provider"],
  adminRole,
  async (req, res) => {
    const result = credentialsSchema.safeParse(req.body);
    if (
      !result.success ||
      (req.path.endsWith("/ai-provider") && result.data.provider !== "openai")
    )
      return res.status(400).json({
        error: "Provide a supported credential and required project settings.",
      });
    const b = result.data,
      team = b.provider === "vercel" ? b.teamId || undefined : undefined,
      ref = b.provider === "supabase" ? b.projectRef : undefined;
    try {
      await probe(b.provider, b.apiKey, team, ref);
    } catch {
      return res.status(400).json({
        error:
          "Provider verification failed. Check project access and permissions.",
      });
    }
    const metadata =
      b.provider === "supabase"
        ? { project_ref: ref }
        : { team_id: team ?? null };
    return saveCredential(res, b.provider, encrypt(b.apiKey), {
      ...metadata,
      credential_configured: true,
    });
  },
);
integrations.delete("/settings/credentials", adminRole, async (req, res) => {
  const p = providerSchema.safeParse(req.query.provider);
  if (!p.success)
    return res.status(400).json({ error: "Unsupported provider." });
  return saveCredential(res, p.data, null, {});
});
integrations.get("/settings", async (_req, res) => {
  const w = res.locals.member.workspace_id,
    a = res.locals.admin;
  const [i, c] = await Promise.all([
    a.from("integrations").select("provider,status").eq("workspace_id", w),
    a.from("integration_credentials").select("provider").eq("workspace_id", w),
  ]);
  const integrations = requireSuccess(i).data.map((item: any) => ({
    ...item,
    status: item.status === "connected" ? "configured" : item.status,
  }));
  res.json({
    role: res.locals.member.role,
    integrations,
    credentials: requireSuccess(c).data,
  });
});

integrations.post("/mcp-tokens", adminRole, async (req, res) => {
  const parsed = z
    .object({ name: z.string().trim().max(60).optional() })
    .safeParse(req.body ?? {});
  if (!parsed.success)
    return res.status(400).json({ error: "Invalid token name." });
  const workspace_id = res.locals.member.workspace_id;
  const token = "devai_" + randomBytes(32).toString("base64url");
  // Migration 003 serializes token creation and counts only active tokens.
  const { error } = await res.locals.admin.from("api_tokens").insert({
    workspace_id,
    name: parsed.data.name || "MCP client",
    token_hash: sha256(token),
    expires_at: new Date(Date.now() + 90 * 86400000).toISOString(),
  });
  if (error?.code === "23514")
    return res
      .status(409)
      .json({ error: "A workspace can have at most 10 active MCP tokens." });
  if (error)
    return res.status(500).json({ error: "Could not create an MCP token." });
  await audit(res, "mcp_token_created", "api_token");
  res.set("Cache-Control", "no-store").json({
    token,
    warning: "Copy this token now. It will not be shown again.",
  });
});
integrations.get("/mcp-tokens", adminRole, async (_req, res) => {
  const { data } = requireSuccess(
    await res.locals.admin
      .from("api_tokens")
      .select("id,name,last_used_at,expires_at,revoked_at,created_at")
      .eq("workspace_id", res.locals.member.workspace_id)
      .order("created_at", { ascending: false }),
  );
  res.set("Cache-Control", "no-store").json({ tokens: data });
});
integrations.delete("/mcp-tokens", adminRole, async (req, res) => {
  const id = z.uuid().safeParse(req.query.id);
  if (!id.success) return res.status(400).json({ error: "Token ID required." });
  const { data } = requireSuccess(
    await res.locals.admin
      .from("api_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id.data)
      .eq("workspace_id", res.locals.member.workspace_id)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle(),
  );
  if (!data) return res.status(404).json({ error: "Active token not found." });
  await audit(res, "mcp_token_revoked", "api_token", { token_id: id.data });
  res.json({ ok: true });
});
