import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { adminClient, userClient } from "../lib/supabase.js";

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  const sb = userClient(token);
  const {
    data: { user },
    error,
  } = await sb.auth.getUser(token);
  if (error && (!error.status || error.status >= 500 || error.status === 429)) {
    return res
      .status(503)
      .json({ error: "Authentication is temporarily unavailable." });
  }
  if (error || !user) return res.status(401).json({ error: "Unauthorized" });

  Object.assign(res.locals, { token, user, supabase: sb });
  // Keep ordinary RLS reads independent of privileged credentials.
  let privileged: ReturnType<typeof adminClient> | undefined;
  Object.defineProperty(res.locals, "admin", {
    configurable: true,
    get: () => (privileged ??= adminClient()),
  });
  next();
}

export async function membership(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const selected = req.get("X-Workspace-Id");
  if (selected !== undefined && !z.uuid().safeParse(selected).success) {
    return res.status(400).json({ error: "Invalid workspace ID." });
  }
  const query = res.locals.supabase
    .from("workspace_members")
    .select("workspace_id,role")
    .eq("user_id", res.locals.user.id);
  if (selected) query.eq("workspace_id", selected);
  const { data, error } = await query
    .order("created_at")
    .order("workspace_id")
    .limit(1)
    .maybeSingle();
  if (error)
    return res
      .status(503)
      .json({ error: "Could not verify workspace membership." });
  if (!data)
    return res
      .status(selected ? 403 : 404)
      .json({ error: "Workspace unavailable." });
  res.locals.member = data;
  next();
}

export function adminRole(_req: Request, res: Response, next: NextFunction) {
  if (!["owner", "admin"].includes(res.locals.member?.role)) {
    return res
      .status(403)
      .json({ error: "Workspace administrator access required." });
  }
  next();
}
