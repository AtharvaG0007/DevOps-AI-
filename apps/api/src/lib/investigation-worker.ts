import { randomUUID } from "node:crypto";
import type { adminClient } from "./supabase.js";
import { decrypt } from "./crypto.js";
import { githubGet } from "./github.js";
import {
  installationToken,
  redact,
  supabaseLogs,
  vercelDeployments,
  vercelEvents,
} from "./integrations.js";
import { investigate, openAI, type Evidence } from "./findings.js";

type Database = ReturnType<typeof adminClient>;
type Job = {
  id: string;
  workspace_id: string;
  created_by: string;
  project_id: string;
  kind: string;
  question: string;
};

export function normalize(
  source: string,
  label: string,
  data: object,
): Evidence {
  return {
    id: randomUUID(),
    source,
    label: redact(label).slice(0, 180),
    excerpt: redact(JSON.stringify(data)).slice(0, 1000),
  };
}

async function collect(
  db: Database,
  job: Job,
  evidence: Evidence[],
  gaps: string[],
) {
  const w = job.workspace_id;
  const [member, project, integrations] = await Promise.all([
    db
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", w)
      .eq("user_id", job.created_by)
      .single(),
    db
      .from("projects")
      .select(
        "repository_full_name,default_branch,vercel_project_id,supabase_project_ref",
      )
      .eq("workspace_id", w)
      .eq("id", job.project_id)
      .is("archived_at", null)
      .single(),
    db
      .from("integrations")
      .select("provider,external_account_id,metadata")
      .eq("workspace_id", w)
      .eq("status", "connected"),
  ]);
  if (!member.data || !project.data || !integrations.data)
    throw new Error("Project unavailable");
  const p = project.data;
  const active = (provider: string) =>
    integrations.data.find((x) => x.provider === provider);
  async function credential(provider: string) {
    const row = await db
      .from("integration_credentials")
      .select("encrypted_value")
      .eq("workspace_id", w)
      .eq("provider", provider)
      .single();
    if (!row.data) throw new Error("Credential unavailable");
    return decrypt(row.data.encrypted_value);
  }
  const key = await credential("ai_openai");
  const github = active("github");
  if (
    github?.external_account_id &&
    /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/.test(p.repository_full_name ?? "") &&
    !/\/\.{1,2}$/.test(p.repository_full_name)
  ) {
    try {
      const token = await installationToken(github.external_account_id);
      const path = "/repos/" + p.repository_full_name + "/commits";
      const commits = await githubGet(
        path +
          "?per_page=5&sha=" +
          encodeURIComponent(p.default_branch || "main"),
        token,
      );
      for (const c of commits.slice(0, 5)) {
        if (!/^[a-f0-9]{40}$/.test(c.sha)) continue;
        evidence.push({
          ...normalize("github", "Commit " + c.sha.slice(0, 7), {
            sha: c.sha,
            message: c.commit.message,
            date: c.commit.author?.date,
          }),
          source_url:
            "https://github.com/" + p.repository_full_name + "/commit/" + c.sha,
        });
      }
      if (/^[a-f0-9]{40}$/.test(commits[0]?.sha)) {
        const checks = await githubGet(
          path + "/" + commits[0].sha + "/check-runs?per_page=10",
          token,
        );
        for (const c of checks.check_runs.slice(0, 10))
          evidence.push(
            normalize("github_checks", "CI check · " + c.name, {
              status: c.status,
              conclusion: c.conclusion,
              summary: c.output?.summary,
            }),
          );
      }
    } catch {
      gaps.push("GitHub checks or commit data could not be retrieved.");
    }
  } else gaps.push("No connected GitHub repository.");
  const vercel = active("vercel");
  if (vercel && p.vercel_project_id) {
    try {
      const token = await credential("vercel_token"),
        team = vercel.metadata?.team_id;
      const deployments = await vercelDeployments(
        token,
        6,
        team,
        p.vercel_project_id,
      );
      const scoped = deployments
        .filter((d) => d.projectId === p.vercel_project_id)
        .slice(0, 6);
      for (const d of scoped)
        evidence.push(
          normalize("vercel", "Deployment " + d.uid, {
            state: d.state,
            createdAt: d.createdAt,
            sha: d.meta?.githubCommitSha,
            branch: d.meta?.githubCommitRef,
          }),
        );
      for (const d of scoped
        .filter((d) => ["ERROR", "CANCELED", "CANCELLED"].includes(d.state))
        .slice(0, 2)) {
        for (const event of (await vercelEvents(token, d.uid, team)).slice(-8))
          evidence.push(
            normalize("vercel_build", "Build " + d.uid, {
              text: event.text,
              level: event.level,
              created: event.created ?? event.date,
            }),
          );
      }
      if (!scoped.length) gaps.push("No matching deployments returned.");
    } catch {
      gaps.push("Deployment or build event collection failed.");
    }
  } else gaps.push("No connected Vercel project.");
  const supabase = active("supabase");
  if (
    p.supabase_project_ref &&
    supabase?.metadata?.project_ref === p.supabase_project_ref
  ) {
    try {
      const rows = await supabaseLogs(
        await credential("supabase_pat"),
        p.supabase_project_ref,
        1,
      );
      for (const row of rows.slice(0, 10)) {
        if (!row || typeof row !== "object" || !("event_message" in row))
          continue;
        evidence.push(
          normalize("supabase", "Supabase log", {
            message: row.event_message,
            timestamp: "timestamp" in row ? row.timestamp : undefined,
          }),
        );
      }
      if (!rows.length)
        gaps.push("No Supabase logs returned for the last hour.");
    } catch {
      gaps.push("Supabase log collection failed.");
    }
  } else gaps.push("No matching Supabase project connection.");
  return key;
}

export async function processNext(db: Database) {
  const claim = randomUUID();
  const { data, error } = await db.rpc("claim_investigation", {
    p_worker: claim,
  });
  if (error) throw new Error("Claim failed");
  const job: Job | undefined = data?.[0];
  if (!job) return false;
  const evidence: Evidence[] = [],
    gaps: string[] = [];
  let failure: string | null =
    "Project access or credential verification failed.";
  let finding = null;
  try {
    const key = await collect(db, job, evidence, gaps);
    failure = "No evidence collected. " + gaps.join(" ");
    if (evidence.length) {
      failure =
        "Model request failed or returned an invalid finding. Check provider access and billing.";
      finding = await investigate(openAI(key), {
        kind: job.kind,
        question: redact(job.question),
        evidence,
        gaps,
      });
      failure = null;
    }
  } catch {
    // Only the current, sanitized failure category crosses the worker boundary.
  }
  const result = await db.rpc("finish_investigation", {
    p_id: job.id,
    p_worker: claim,
    p_evidence: evidence,
    p_finding: finding,
    p_error: failure,
  });
  if (result.error || result.data !== true)
    throw new Error("Completion failed or lease lost");
  return true;
}
