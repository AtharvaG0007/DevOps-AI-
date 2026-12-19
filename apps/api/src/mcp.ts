import type express from "express";
import { adminClient } from "./lib/supabase.js";
import { sha256, decrypt } from "./lib/crypto.js";
import {
  installationToken,
  redact,
  supabaseLogs,
  vercelDeployments,
  vercelEvents,
} from "./lib/integrations.js";
export const mcp: express.RequestHandler = async (req, res, next) => {
  try {
    const match = req.headers.authorization?.match(
      /^Bearer (devai_[A-Za-z0-9_-]+)$/,
    );
    if (!match)
      return res.status(401).json({ error: "Bearer MCP token required." });
    const a = adminClient(),
      hash = sha256(match[1]),
      { data: t, error } = await a
        .from("api_tokens")
        .select("id,workspace_id,expires_at,revoked_at")
        .eq("token_hash", hash)
        .maybeSingle();
    if (error)
      return res.status(503).json({ error: "Token verification unavailable." });
    if (
      !t ||
      t.revoked_at ||
      (t.expires_at !== null && !(Date.parse(t.expires_at) > Date.now()))
    )
      return res.status(401).json({ error: "Invalid or expired MCP token." });
    const { data: allowed, error: quotaError } = await a.rpc(
      "consume_mcp_request",
      { p_token: t.id, p_workspace: t.workspace_id },
    );
    if (quotaError)
      return res.status(503).json({ error: "Usage verification unavailable." });
    if (!allowed)
      return res
        .status(429)
        .json({ error: "Workspace MCP request limit reached." });
    const { McpServer, createMcpHandler } =
      await import("@modelcontextprotocol/server");
    const { toNodeHandler } = await import("@modelcontextprotocol/node");
    const zod = await import("zod/v4");
    // The SDK serializes thrown tool errors. Keep provider responses out of MCP.
    const safeTool =
      <T>(operation: () => Promise<T>) =>
      async () => {
        try {
          return await operation();
        } catch {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text: "Tool unavailable. Verify connection health and retry.",
              },
            ],
          };
        }
      };
    const make = () => {
      const s = new McpServer({ name: "devops-ai", version: "0.1.0" });
      s.registerTool(
        "get_workspace_overview",
        {
          description: "Get a safe summary of this workspace.",
          inputSchema: zod.object({}),
        },
        safeTool(async () => {
          const results = await Promise.all([
            a
              .from("projects")
              .select("id", { count: "exact", head: true })
              .eq("workspace_id", t.workspace_id),
            a
              .from("investigations")
              .select("id", { count: "exact", head: true })
              .eq("workspace_id", t.workspace_id),
            a
              .from("integrations")
              .select("provider,status")
              .eq("workspace_id", t.workspace_id),
          ]);
          if (results.some((result) => result.error))
            throw Error("Workspace data unavailable.");
          const [
            { count: projects },
            { count: investigations },
            { data: integrations },
          ] = results;
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  projects: projects ?? 0,
                  investigations: investigations ?? 0,
                  integrations: (integrations ?? []).map((row) => ({
                    ...row,
                    status:
                      row.status === "connected" ? "configured" : row.status,
                  })),
                }),
              },
            ],
          };
        }),
      );
      s.registerTool(
        "list_projects",
        {
          description: "List workspace projects.",
          inputSchema: zod.object({}),
        },
        safeTool(async () => {
          const { data, error } = await a
            .from("projects")
            .select("id,name,repository_full_name,default_branch,created_at")
            .eq("workspace_id", t.workspace_id)
            .limit(100);
          if (error) throw Error("Unable to retrieve projects.");
          return {
            content: [{ type: "text", text: JSON.stringify(data ?? []) }],
          };
        }),
      );
      s.registerTool(
        "list_github_repositories",
        {
          description: "List repositories available through GitHub App.",
          inputSchema: zod.object({}),
        },
        safeTool(async () => {
          const { data: i, error: lookupError } = await a
            .from("integrations")
            .select("external_account_id")
            .eq("workspace_id", t.workspace_id)
            .eq("provider", "github")
            .eq("status", "connected")
            .maybeSingle();
          if (lookupError) throw Error("Provider status unavailable.");
          if (!i?.external_account_id)
            return {
              content: [{ type: "text", text: "GitHub is not connected." }],
            };
          const token = await installationToken(i.external_account_id),
            r = await fetch(
              "https://api.github.com/installation/repositories?per_page=100",
              {
                redirect: "error",
                signal: AbortSignal.timeout(10000),
                headers: {
                  Authorization: `Bearer ${token}`,
                  Accept: "application/vnd.github+json",
                  "X-GitHub-Api-Version": "2022-11-28",
                },
              },
            );
          if (!r.ok) throw Error("GitHub repository lookup failed.");
          const b = (await r.json()) as any;
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  (b.repositories ?? []).map((x: any) => ({
                    full_name: x.full_name,
                    private: x.private,
                    default_branch: x.default_branch,
                    url: x.html_url,
                  })),
                ),
              },
            ],
          };
        }),
      );
      s.registerTool(
        "list_vercel_deployments",
        {
          description: "List recent Vercel deployments.",
          inputSchema: zod.object({}),
        },
        safeTool(async () => {
          const [
            { data: c, error: credentialError },
            { data: i, error: integrationError },
          ] = await Promise.all([
            a
              .from("integration_credentials")
              .select("encrypted_value")
              .eq("workspace_id", t.workspace_id)
              .eq("provider", "vercel_token")
              .maybeSingle(),
            a
              .from("integrations")
              .select("metadata")
              .eq("status", "connected")
              .eq("workspace_id", t.workspace_id)
              .eq("provider", "vercel")
              .maybeSingle(),
          ]);
          if (credentialError || integrationError)
            throw Error("Provider status unavailable.");
          if (!c || !i)
            return {
              content: [{ type: "text", text: "Vercel is not connected." }],
            };
          const ds = await vercelDeployments(
            decrypt(c.encrypted_value),
            10,
            typeof i?.metadata?.team_id === "string"
              ? i.metadata.team_id
              : undefined,
          );
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  ds.map((d) => ({
                    id: d.uid,
                    name: d.name,
                    state: d.state,
                    createdAt: d.createdAt,
                    url: d.url,
                    commitSha: d.meta?.githubCommitSha,
                    branch: d.meta?.githubCommitRef,
                  })),
                ),
              },
            ],
          };
        }),
      );
      s.registerTool(
        "get_failed_vercel_build_events",
        {
          description:
            "List recent build events for failed Vercel deployments.",
          inputSchema: zod.object({}),
        },
        safeTool(async () => {
          const [
            { data: c, error: credentialError },
            { data: i, error: integrationError },
          ] = await Promise.all([
            a
              .from("integration_credentials")
              .select("encrypted_value")
              .eq("workspace_id", t.workspace_id)
              .eq("provider", "vercel_token")
              .maybeSingle(),
            a
              .from("integrations")
              .select("metadata")
              .eq("status", "connected")
              .eq("workspace_id", t.workspace_id)
              .eq("provider", "vercel")
              .maybeSingle(),
          ]);
          if (credentialError || integrationError)
            throw Error("Provider status unavailable.");
          if (!c || !i)
            return {
              content: [{ type: "text", text: "Vercel is not connected." }],
            };
          const token = decrypt(c.encrypted_value),
            team =
              typeof i?.metadata?.team_id === "string"
                ? i.metadata.team_id
                : undefined,
            ds = await vercelDeployments(token, 10, team),
            out = [];
          for (const d of ds
            .filter((d) =>
              ["ERROR", "CANCELED", "CANCELLED"].includes(
                String(d.state).toUpperCase(),
              ),
            )
            .slice(0, 2))
            try {
              out.push({
                deployment: d.name,
                events: (await vercelEvents(token, d.uid, team))
                  .slice(-60)
                  .map((e: any) => ({ text: redact(e.text ?? "") })),
              });
            } catch {
              out.push({
                deployment: d.name,
                error: "Build events unavailable",
              });
            }
          return { content: [{ type: "text", text: JSON.stringify(out) }] };
        }),
      );
      s.registerTool(
        "supabase_get_recent_logs",
        {
          description: "Get bounded recent Supabase diagnostics.",
          inputSchema: zod.object({}),
        },
        safeTool(async () => {
          const [
            { data: c, error: credentialError },
            { data: i, error: integrationError },
          ] = await Promise.all([
            a
              .from("integration_credentials")
              .select("encrypted_value")
              .eq("workspace_id", t.workspace_id)
              .eq("provider", "supabase_pat")
              .maybeSingle(),
            a
              .from("integrations")
              .select("metadata")
              .eq("status", "connected")
              .eq("workspace_id", t.workspace_id)
              .eq("provider", "supabase")
              .maybeSingle(),
          ]);
          if (credentialError || integrationError)
            throw Error("Provider status unavailable.");
          if (!c || typeof i?.metadata?.project_ref !== "string")
            return {
              content: [{ type: "text", text: "Supabase is not connected." }],
            };
          const logs = await supabaseLogs(
            decrypt(c.encrypted_value),
            i.metadata.project_ref,
            1,
          );
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  logs.slice(0, 50).map((x) => redact(JSON.stringify(x))),
                ),
              },
            ],
          };
        }),
      );
      return s;
    };
    const handler = toNodeHandler(createMcpHandler(make));
    await handler(req, res, req.body);
  } catch (e) {
    next(e);
  }
};
