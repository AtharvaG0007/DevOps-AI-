import { createPrivateKey } from "node:crypto";
import { SignJWT } from "jose";
function pem(v: string) {
  return v.replace(/\\n/g, "\n");
}
export async function installationToken(id: string) {
  if (!/^[1-9][0-9]{0,19}$/.test(id)) throw new Error("Invalid installation.");
  const app = process.env.GITHUB_APP_ID,
    key = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!app || !key)
    throw new Error("GitHub App credentials are not configured.");
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(app)
    .setIssuedAt()
    .setExpirationTime("8m")
    .sign(createPrivateKey({ key: pem(key), format: "pem" }));
  const r = await fetch(
    `https://api.github.com/app/installations/${encodeURIComponent(id)}/access_tokens`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    },
  );
  if (!r.ok) throw new Error("GitHub installation token request failed.");
  const b = (await r.json()) as { token?: string };
  if (!b.token) throw new Error("GitHub returned no installation token.");
  return b.token;
}
import { z } from "zod";
const resourceId = z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/);
const projectRef = z.string().regex(/^[a-z0-9]{15,25}$/);
async function getJson(url: URL, token: string) {
  const r = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  if (!r.ok) throw new Error("Provider request failed.");
  return r.json();
}
function vercel(path: string, team?: string) {
  const url = new URL("https://api.vercel.com" + path);
  if (team) url.searchParams.set("teamId", resourceId.parse(team));
  return url;
}
const project = z.object({ id: resourceId, name: z.string() });
const deployment = z.object({
  uid: z.string(),
  name: z.string(),
  state: z.string(),
  createdAt: z.number(),
  url: z.string().nullish(),
  projectId: z.string().optional(),
  meta: z
    .object({
      githubCommitSha: z.string().optional(),
      githubCommitMessage: z.string().transform(redact).optional(),
      githubCommitRef: z.string().optional(),
    })
    .nullish(),
});
export async function vercelProjects(
  token: string,
  team?: string,
  until?: number,
) {
  const url = vercel("/v9/projects?limit=100", team);
  if (until) url.searchParams.set("until", String(until));
  const data = await getJson(url, token);
  return {
    projects: z.array(project).parse(data.projects),
    next: z.number().nullish().parse(data.pagination?.next) ?? null,
  };
}
export async function vercelDeployments(
  token: string,
  limit = 10,
  team?: string,
  projectId?: string,
) {
  const url = vercel("/v6/deployments", team);
  url.searchParams.set("limit", String(Math.min(Math.max(limit, 1), 20)));
  if (projectId) url.searchParams.set("projectId", resourceId.parse(projectId));
  const { deployments } = await getJson(url, token);
  const rows = z.array(deployment).parse(deployments);
  return projectId ? rows.filter((d) => d.projectId === projectId) : rows;
}
export async function vercelDetails(token: string, id: string, team?: string) {
  const data = await getJson(
    vercel("/v13/deployments/" + resourceId.parse(id), team),
    token,
  );
  return z
    .object({
      id: resourceId,
      name: z.string(),
      projectId: z.string(),
      readyState: z.string(),
      url: z.string().nullish(),
      createdAt: z.number(),
      errorMessage: z.string().transform(redact).nullish(),
    })
    .parse(data);
}
export async function vercelEvents(token: string, id: string, team?: string) {
  const body = await getJson(
    vercel(
      "/v2/deployments/" + resourceId.parse(id) + "/events?limit=100",
      team,
    ),
    token,
  );
  return z
    .array(
      z.object({
        type: z.string().optional(),
        level: z.string().optional(),
        date: z.number().optional(),
        created: z.number().optional(),
        text: z.string().transform(redact).nullish(),
      }),
    )
    .parse(Array.isArray(body) ? body : body.events)
    .slice(-100);
}
export async function supabaseProjects(token: string) {
  const data = await getJson(
    new URL("https://api.supabase.com/v1/projects"),
    token,
  );
  return z.array(project.extend({ id: projectRef })).parse(data);
}
export async function supabaseLogs(token: string, ref: string, hours = 1) {
  const end = new Date(),
    start = new Date(
      end.getTime() - Math.min(Math.max(hours, 1), 24) * 3600000,
    );
  const sql =
    "select timestamp, event_message, source, log_attributes['response.status_code'] as status_code, log_attributes['request.path'] as request_path from logs where source in ('edge_logs','postgres_logs') order by timestamp desc limit 100";
  const url = new URL(
    "https://api.supabase.com/v1/projects/" +
      projectRef.parse(ref) +
      "/analytics/endpoints/logs",
  );
  url.search = new URLSearchParams({
    sql,
    iso_timestamp_start: start.toISOString(),
    iso_timestamp_end: end.toISOString(),
  }).toString();
  const data = await getJson(url, token);
  if (data.error) throw new Error("Supabase logs query failed.");
  return z
    .array(
      z.object({
        timestamp: z.union([z.number(), z.string()]).nullish(),
        source: z.string().nullish(),
        event_message: z.string().transform(redact).nullish(),
        status_code: z.union([z.string(), z.number()]).nullish(),
        request_path: z
          .string()
          .transform((path) => redact(path.split("?")[0]))
          .nullish(),
      }),
    )
    .parse(data.result)
    .slice(0, 100);
}
export async function verifyOpenAI(token: string) {
  const data = await getJson(
    new URL("https://api.openai.com/v1/models"),
    token,
  );
  z.array(z.object({ id: z.string() })).parse(data.data);
}

export function redact(value: string) {
  return value
    .replace(/((?:bearer|basic)\s+)[A-Za-z0-9._~+/-]+=*/gi, "$1[REDACTED]")
    .replace(
      /(?:sk-|gh[pousr]_|github_pat_|sbp_|sb_secret_|devai_|vcp_)[A-Za-z0-9_-]{8,}/gi,
      "[REDACTED]",
    )
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/([\w+.-]{1,20}:\/\/)[^\s/@]+@/g, "$1[REDACTED]@")
    .replace(
      /((?:[\w-]{0,80}(?:token|password|secret|api[_-]?key)|key|authorization|cookie)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^&\s,;}]+)/gi,
      "$1[REDACTED]",
    );
}
