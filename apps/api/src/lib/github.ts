import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { installationToken } from "./integrations.js";

const stateSchema = z.object({
  workspace_id: z.uuid(),
  user_id: z.uuid(),
  exp: z.number().int(),
  nonce: z.string().length(32),
});

function sign(body: string, secret: string) {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function createInstallState(
  workspace_id: string,
  user_id: string,
  secret: string,
) {
  const body = Buffer.from(
    JSON.stringify({
      workspace_id,
      user_id,
      exp: Date.now() + 600_000,
      nonce: randomBytes(24).toString("base64url"),
    }),
  ).toString("base64url");
  return body + "." + sign(body, secret);
}

export function readInstallState(
  state: unknown,
  cookie: unknown,
  secret: string,
) {
  if (
    !secret ||
    typeof state !== "string" ||
    state !== cookie ||
    state.length > 1024
  )
    return null;
  const [body, signature, ...extra] = state.split(".");
  if (extra.length || !signature || !/^[a-zA-Z0-9_-]{43}$/.test(signature))
    return null;
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(body, secret))))
    return null;
  const parsed = stateSchema.safeParse(
    JSON.parse(Buffer.from(body, "base64url").toString("utf8")),
  );
  return parsed.success && parsed.data.exp > Date.now() ? parsed.data : null;
}

export async function githubGet(path: string, token: string) {
  const response = await fetch("https://api.github.com" + path, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("GitHub request failed.");
  return response.json();
}

// App-wide JWT access alone cannot authorize a workspace. Require the installing
// user's OAuth grant and proof that the user controls the installation owner.
export async function verifyInstall(id: string, code: string) {
  const client_id = process.env.GITHUB_APP_CLIENT_ID,
    client_secret = process.env.GITHUB_APP_CLIENT_SECRET;
  if (!client_id || !client_secret)
    throw new Error("Missing GitHub configuration.");
  const r = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id, client_secret, code }),
  });
  if (!r.ok) throw new Error("GitHub authorization failed.");
  const { access_token } = z
    .object({ access_token: z.string().min(1) })
    .parse(await r.json());
  const user = z
    .object({ id: z.number().int().positive() })
    .parse(await githubGet("/user", access_token));
  const schema = z.object({
    installations: z.array(
      z.object({
        id: z.number(),
        app_id: z.number(),
        suspended_at: z.string().nullable(),
        account: z.object({
          id: z.number(),
          type: z.string(),
          login: z.string(),
        }),
      }),
    ),
  });
  for (let page = 1; page <= 10; page++) {
    const { installations } = schema.parse(
      await githubGet(
        "/user/installations?per_page=100&page=" + page,
        access_token,
      ),
    );
    const match = installations.find((item) => String(item.id) === id);
    if (match) {
      if (
        String(match.app_id) !== process.env.GITHUB_APP_ID ||
        match.suspended_at !== null
      )
        return false;
      if (match.account.type === "Organization") {
        const membership = await githubGet(
          "/user/memberships/orgs/" + encodeURIComponent(match.account.login),
          access_token,
        );
        if (membership?.state !== "active" || membership?.role !== "admin")
          return false;
      } else if (match.account.type !== "User" || match.account.id !== user.id)
        return false;
      await installationToken(id);
      return true;
    }
    if (installations.length < 100) break;
  }
  return false;
}
