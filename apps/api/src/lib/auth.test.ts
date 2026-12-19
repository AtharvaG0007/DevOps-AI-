import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { createApp } from "../server.js";

const uid = "fce7f468-f4ec-4616-99fc-271dfe8bb7f8";
const wid = "b61b7569-86ed-49b6-a255-3e3649d294e6";
const other = "4532da88-42c5-4569-bcfb-ed1c96652609";

test("workspace API with the real Supabase client and an isolated HTTP fixture", async (t) => {
  const saved = { ...process.env };
  t.after(() => {
    for (const key of [
      "SUPABASE_URL",
      "SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
    ]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
  async function listen(app: express.Express) {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => {
      server.close();
    });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    return "http://127.0.0.1:" + address.port;
  }

  let unavailable = "";
  const upstream = express();
  upstream.use(express.json());
  upstream.get("/auth/v1/user", (req, res) => {
    if (req.get("Authorization") !== "Bearer valid")
      return res.status(401).json({ message: "Invalid token" });
    res.json({
      id: uid,
      email: "user@example.test",
      user_metadata: { internal: "not for dashboard" },
    });
  });
  upstream.post("/rest/v1/rpc/create_workspace", (req, res) => {
    if (req.body.p_name !== "Team") return res.sendStatus(400);
    res.json(wid);
  });
  upstream.get("/rest/v1/:table", (req, res) => {
    if (req.get("Authorization") !== "Bearer valid") return res.sendStatus(403);
    const table = req.params.table;
    if (unavailable === table)
      return res.status(400).json({ message: "database detail" });
    if (table === "workspace_members") {
      if (req.query.user_id !== "eq." + uid) return res.sendStatus(400);
      return res.json(
        req.query.workspace_id === "eq." + wid
          ? [{ workspace_id: wid, role: "member" }]
          : [],
      );
    }
    if (table === "workspaces")
      return res.json(
        req.query.id === "eq." + wid ? [{ id: wid, name: "Team" }] : [],
      );
    if (req.query.workspace_id !== "eq." + wid) return res.sendStatus(403);
    if (table === "projects") {
      if (
        req.query.archived_at !== "is.null" ||
        req.query["latest.limit"] !== "1"
      )
        return res.sendStatus(400);
      return res
        .set("Content-Range", "0-0/1")
        .json([{ id: other, name: "Web", latest: [] }]);
    }
    res.set("Content-Range", "*/0").json([]);
  });
  const url = await listen(upstream);
  const base = (await listen(createApp())) + "/api/v1";
  function request(
    path = "/dashboard",
    workspace = wid,
    token = "valid",
    body?: object,
  ) {
    return fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "X-Workspace-Id": workspace,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_ANON_KEY = "test-public";
  await t.test(
    "no bearer is denied and missing service configuration is distinct",
    async () => {
      assert.equal((await fetch(base + "/dashboard")).status, 401);
      assert.equal((await request()).status, 503);
    },
  );
  process.env.SUPABASE_URL = url;
  await t.test(
    "invalid token, malformed selection and foreign workspace are rejected",
    async () => {
      assert.equal((await request("/dashboard", wid, "expired")).status, 401);
      assert.equal((await request("/dashboard", "bad")).status, 400);
      assert.equal((await request("/dashboard", other)).status, 403);
    },
  );
  await t.test(
    "members cannot change roles and new users can create a workspace",
    async () => {
      assert.equal(
        (
          await request("/workspaces/members", wid, "valid", {
            user_id: other,
            role: "admin",
          })
        ).status,
        403,
      );
      assert.equal(
        (await request("/workspaces", other, "valid", { name: "  " })).status,
        400,
      );
      const created = await request("/workspaces", other, "valid", {
        name: " Team ",
      });
      assert.equal(created.status, 201);
      assert.equal((await created.json()).workspace.id, wid);
    },
  );
  await t.test(
    "RLS dashboard requires no service key, returns exact counts and omits private metadata",
    async () => {
      const response = await request();
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.projectCount, 1);
      assert.equal(body.failedCount, 0);
      assert.equal(body.user.user_metadata, undefined);
      assert.equal(body.projectHealth[0].lastInvestigationStatus, null);
    },
  );
  await t.test(
    "membership and dashboard failures never appear as missing or empty workspaces",
    async () => {
      for (unavailable of ["workspace_members", "projects", "investigations"]) {
        const result = await request();
        assert.equal(result.status, 503);
        assert.doesNotMatch(
          await result.text(),
          /database detail|projectCount/,
        );
      }
    },
  );
});
