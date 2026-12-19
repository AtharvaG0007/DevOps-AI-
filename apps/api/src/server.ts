import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { projects } from "./routes/projects.js";
import { dashboard } from "./routes/dashboard.js";
import { investigations } from "./routes/investigations.js";
import { integrations, githubCallback } from "./routes/integrations.js";
import { workspaces } from "./routes/workspaces.js";
import { adminClient, SupabaseConfigurationError } from "./lib/supabase.js";
import { mcp } from "./mcp.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  const origins = (value: string) =>
    value
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  const web = origins(process.env.WEB_ORIGIN ?? "http://localhost:5173");
  const clients = origins(process.env.MCP_ALLOWED_ORIGINS ?? "");
  app.use((req, res, next) => {
    const id = randomUUID(),
      start = Date.now();
    res.set({
      "X-Request-Id": id,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    });
    res.on("finish", () =>
      console.info(
        JSON.stringify({
          id,
          method: req.method,
          route: req.route?.path ?? "unmatched",
          status: res.statusCode,
          ms: Date.now() - start,
        }),
      ),
    );
    next();
  });
  app.use((req, res, next) => {
    const isMcp = /^\/api\/v1\/mcp\/?$/i.test(req.path);
    const origin = req.get("Origin");
    if (
      (origin && !(isMcp ? clients : web).includes(origin)) ||
      (isMcp && req.method === "OPTIONS" && !origin)
    )
      return res.status(403).json({ error: "Origin not allowed" });
    cors({
      origin: true,
      credentials: !isMcp,
      allowedHeaders: [
        "Authorization",
        "Content-Type",
        "X-Workspace-Id",
        "Mcp-Protocol-Version",
        "Mcp-Session-Id",
        "Last-Event-ID",
      ],
      exposedHeaders: [
        "Mcp-Session-Id",
        "Mcp-Protocol-Version",
        "X-Request-Id",
      ],
    })(req, res, next);
  });
  app.use(
    "/api/v1",
    rateLimit({
      windowMs: 60000,
      limit: 120,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests." },
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.get("/api/v1/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/v1/ready", async (_req, res) => {
    if (
      !process.env.SUPABASE_ANON_KEY?.trim() ||
      Buffer.from(
        process.env.CREDENTIAL_ENCRYPTION_KEY ||
          process.env.CREDENTIALS_ENCRYPTION_KEY ||
          "",
        "base64",
      ).length !== 32
    )
      return res.status(503).json({ status: "unavailable" });
    try {
      const { error } = await adminClient()
        .from("investigation_events")
        .select("id", { head: true })
        .limit(1)
        .abortSignal(AbortSignal.timeout(2500));
      if (!error) return res.json({ status: "ready" });
    } catch {
      /* Never expose configuration or database diagnostics here. */
    }
    res.status(503).json({ status: "unavailable" });
  });
  app.use("/api/v1/projects", projects);
  app.use("/api/v1/investigations", investigations);
  app.get("/api/v1/github/callback", githubCallback);
  app.use("/api/v1/workspaces", workspaces);
  app.use("/api/v1/dashboard", dashboard);
  app.all("/api/v1/mcp", mcp);
  app.use("/api/v1", integrations);
  app.use((_req, res) =>
    res.status(404).json({ error: "Endpoint not found." }),
  );
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) return next(err);
      const type = (err as { type?: string })?.type;
      if (type === "entity.parse.failed")
        return res.status(400).json({ error: "Invalid JSON." });
      if (type === "entity.too.large")
        return res.status(413).json({ error: "Request too large." });
      if (err instanceof SupabaseConfigurationError)
        return res
          .status(503)
          .json({ error: "Supabase server configuration is incomplete." });
      res.status(500).json({
        error: "Internal server error",
        requestId: res.get("X-Request-Id"),
      });
    },
  );
  return app;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const port = Number(process.env.PORT ?? 5000);
  createApp().listen(port, () =>
    console.info("DevOps AI API listening on", port),
  );
}
