import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { once } from "node:events";
import express from "express";
import { createApp } from "../server.js";
import { sha256 } from "./crypto.js";

async function listen(t: TestContext, app: express.Express) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  return "http://127.0.0.1:" + addr.port;
}
test("HTTP boundaries and MCP dispatch", async (t) => {
  const old = process.env;
  process.env = {
    ...old,
    WEB_ORIGIN: "https://web.example",
    MCP_ALLOWED_ORIGINS: "https://client.example",
    SUPABASE_URL: "",
  };
  t.after(() => {
    process.env = old;
  });
  const api = (await listen(t, createApp())) + "/api/v1";
  await t.test(
    "safe config error, JSON rejection and correlation",
    async () => {
      const a = await fetch(api + "/dashboard");
      assert.equal(a.status, 401);
      const b = await fetch(api + "/dashboard", {
        headers: { Authorization: "Bearer sample" },
      });
      assert.equal(b.status, 503);
      assert.ok(b.headers.get("x-request-id"));
      assert.notEqual(
        b.headers.get("x-request-id"),
        a.headers.get("x-request-id"),
      );
      assert.equal(b.headers.get("x-content-type-options"), "nosniff");
      const c = await fetch(api + "/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{broken",
      });
      assert.equal(c.status, 400);
      assert.doesNotMatch(await c.text(), /broken/);
    },
  );
  await t.test(
    "distinct web and MCP allowlists including preflight",
    async () => {
      for (const method of ["OPTIONS", "POST"]) {
        assert.equal(
          (
            await fetch(api + "/MCP/", {
              method,
              headers: { Origin: "https://web.example" },
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await fetch(api + "/projects", {
              method,
              headers: { Origin: "https://client.example" },
            })
          ).status,
          403,
        );
      }
      const ok = await fetch(api + "/mcp", {
        method: "OPTIONS",
        headers: { Origin: "https://client.example" },
      });
      assert.equal(ok.status, 204);
      assert.equal(
        ok.headers.get("access-control-allow-origin"),
        "https://client.example",
      );
    },
  );
  const fixture = express();
  const token = "devai_test_token";
  const record = {
    id: "token",
    workspace_id: "tenant",
    expires_at: null as string | null,
    revoked_at: null as string | null,
  };
  let allowed = true;
  fixture.use(express.json());
  fixture.get("/rest/v1/api_tokens", (req, res) =>
    res.json(req.query.token_hash === "eq." + sha256(token) ? [record] : []),
  );
  fixture.post("/rest/v1/rpc/consume_mcp_request", (req, res) =>
    res.json(
      allowed &&
        req.body.p_workspace === "tenant" &&
        req.body.p_token === "token",
    ),
  );
  fixture.get("/rest/v1/projects", (req, res) =>
    res.json(
      req.query.workspace_id === "eq.tenant"
        ? [{ name: "Scoped Project" }]
        : [],
    ),
  );
  process.env.SUPABASE_URL = await listen(t, fixture);
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
  const call = () =>
    fetch(api + "/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "tools/call",
        id: 1,
        params: { name: "list_projects", arguments: {} },
      }),
      signal: AbortSignal.timeout(10000),
    });
  await t.test("SDK returns only token workspace data", async () => {
    const r = await call();
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Scoped Project/);
  });
  await t.test("quota, expiry and revocation prevent dispatch", async () => {
    allowed = false;
    assert.equal((await call()).status, 429);
    allowed = true;
    record.expires_at = new Date(0).toISOString();
    assert.equal((await call()).status, 401);
    record.expires_at = null;
    record.revoked_at = new Date().toISOString();
    assert.equal((await call()).status, 401);
  });
});

test("investigation admission, progress, scoped review and tenant rejection", async (t) => {
  const old = process.env;
  process.env = {
    ...old,
    SUPABASE_ANON_KEY: "anon-test",
    SUPABASE_SERVICE_ROLE_KEY: "test-server",
    CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64"),
  };
  t.after(() => {
    process.env = old;
  });
  const fixture = express();
  fixture.use(express.json());
  const workspace = "075ca437-b22c-4933-b71d-401481487bf8";
  const id = "dce123a1-afcd-4b03-84d5-4c052cc0ad30";
  const projectId = "9043c56a-96ec-45fe-bf37-000d35fc1392";
  let status = "queued",
    queued = false;
  fixture.get("/auth/v1/user", (_req, res) => res.json({ id: "tester" }));
  fixture.get("/rest/v1/workspace_members", (req, res) =>
    res.json(
      req.query.workspace_id === "eq." + workspace
        ? [{ workspace_id: workspace, role: "member" }]
        : [],
    ),
  );
  fixture.post("/rest/v1/rpc/enqueue_investigation", (req, res) => {
    const body = req.body;
    if (
      req.get("Authorization") !== "Bearer test-server" ||
      body.p_workspace !== workspace ||
      body.p_user !== "tester" ||
      body.p_project !== projectId ||
      body.p_kind !== "build" ||
      body.p_question.includes("sensitive")
    )
      return res.sendStatus(403);
    queued = true;
    res.json(id);
  });
  fixture.get("/rest/v1/investigations", (req, res) =>
    res.json(
      queued &&
        req.query.workspace_id === "eq." + workspace &&
        req.query.id === "eq." + id
        ? [{ id, status }]
        : [],
    ),
  );
  fixture.patch("/rest/v1/investigations", (req, res) => {
    if (
      req.query.workspace_id !== "eq." + workspace ||
      req.query.id !== "eq." + id ||
      req.query.status !== "eq." + status
    )
      return res.json([]);
    res.json([{ id, ...req.body }]);
  });
  fixture.get("/rest/v1/:table", (req, res) => {
    if (req.method === "HEAD") return res.sendStatus(200);
    if (req.query.investigation_id !== "eq." + id) return res.sendStatus(403);
    if (req.params.table === "investigation_events")
      return res.json([{ event: status }]);
    if (status === "completed" && req.params.table === "investigation_findings")
      return res.json([{ evidence_ids: ["source"] }]);
    res.json([]);
  });
  process.env.SUPABASE_URL = await listen(t, fixture);
  const base = (await listen(t, createApp())) + "/api/v1";
  assert.equal((await fetch(base + "/ready")).status, 200);
  const url = base + "/investigations";
  const headers = {
    Authorization: "Bearer test",
    "X-Workspace-Id": workspace,
    "Content-Type": "application/json",
  };
  const post = (body: object) =>
    fetch(url, { headers, method: "POST", body: JSON.stringify(body) });
  assert.equal((await post({ kind: "unknown", projectId })).status, 400);
  const created = await post({
    projectId,
    kind: "build",
    question: "Check failed task password=sensitive",
  });
  assert.equal(created.status, 202);
  assert.deepEqual(await created.json(), { id, status });
  const item = url + "/" + id;
  const resolve = () =>
    fetch(item, {
      headers,
      method: "PATCH",
      body: JSON.stringify({ resolved: true }),
    });
  assert.equal((await resolve()).status, 404);
  for (status of ["queued", "running", "completed"]) {
    const body = await (await fetch(item, { headers })).json();
    assert.equal(body.investigation.status, status);
    assert.equal(body.events[0].event, status);
    if (status === "completed")
      assert.deepEqual(body.finding.evidence_ids, ["source"]);
  }
  assert.equal((await resolve()).status, 200);
  assert.equal(
    (
      await fetch(item, {
        headers: { ...headers, "X-Workspace-Id": projectId },
      })
    ).status,
    403,
  );
});
