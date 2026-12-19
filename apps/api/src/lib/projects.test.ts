import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { createApp } from "../server.js";

const user = "c2136f44-cd72-44a7-a07b-95f11e561df4";
const workspace = "b61b7569-86ed-49b6-a255-3e3649d294e6";
const project = "77d42002-8c50-476f-944a-276afca9cab3";
const foreign = "4740d327-df69-42f4-b70c-fb4085b7bf3d";

test("project lifecycle through Express and the Supabase client", async (t) => {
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
  const db = express();
  db.use(express.json());
  let role = "owner";
  type Record = {
    id: string;
    workspace_id: string;
    name: string;
    archived_at: string | null;
  };
  const rows: Record[] = [
    { id: foreign, workspace_id: foreign, name: "Private", archived_at: null },
  ];

  db.get("/auth/v1/user", (_req, res) => res.json({ id: user }));
  db.get("/rest/v1/workspace_members", (req, res) => {
    if (
      req.query.user_id !== "eq." + user ||
      req.query.workspace_id !== "eq." + workspace
    )
      return res.sendStatus(403);
    res.json([{ workspace_id: workspace, role }]);
  });
  db.post("/rest/v1/projects", (req, res) => {
    if (
      req.get("Authorization") !== "Bearer test-service" ||
      req.body.workspace_id !== workspace
    )
      return res.sendStatus(403);
    const row = { ...req.body, id: project, archived_at: null };
    rows.push(row);
    res.status(201).json(row);
  });
  db.patch("/rest/v1/projects", (req, res) => {
    if (
      req.get("Authorization") !== "Bearer test-service" ||
      req.query.workspace_id !== "eq." + workspace
    )
      return res.sendStatus(403);
    const row = rows.find(
      (r) =>
        req.query.id === "eq." + r.id &&
        req.query.workspace_id === "eq." + r.workspace_id,
    );
    if (row) Object.assign(row, req.body);
    res.json(row ? [row] : []);
  });
  db.get("/rest/v1/:table", (req, res) => {
    if (
      req.get("Authorization") !== "Bearer test-user" ||
      req.query.workspace_id !== "eq." + workspace
    )
      return res.sendStatus(403);
    if (req.params.table === "integrations") return res.json([]);
    if (req.params.table === "investigations")
      return res.json(
        req.query.project_id === "eq." + project ? [{ title: "Build" }] : [],
      );
    const scoped = rows.filter(
      (row) => req.query.workspace_id === "eq." + row.workspace_id,
    );
    if (req.query.id)
      return res.json(scoped.filter((row) => req.query.id === "eq." + row.id));
    const matching = scoped.filter(
      (row) =>
        req.query.archived_at === (row.archived_at ? "not.is.null" : "is.null"),
    );
    const start = Number(req.query.offset),
      end = start + Number(req.query.limit);
    res
      .set("Content-Range", "*/" + matching.length)
      .json(matching.slice(start, end));
  });
  process.env.SUPABASE_URL = await listen(db);
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
  process.env.SUPABASE_ANON_KEY = "test-public";
  const base = (await listen(createApp())) + "/api/v1/projects";
  async function request(
    status: number,
    path = "",
    method = "GET",
    payload?: object,
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        Authorization: "Bearer test-user",
        "X-Workspace-Id": workspace,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  await t.test(
    "rejects injected workspace, malformed repository, unverified repository and invalid filters",
    async () => {
      await request(400, "", "POST", { name: "A", workspace_id: foreign });
      await request(400, "", "POST", { repositoryFullName: "org/.." });
      await request(403, "", "POST", { repositoryFullName: "org/repo" });
      await request(400, "?archived=maybe");
      await request(400, "?limit=101");
      assert.equal(rows.length, 1);
    },
  );
  await t.test(
    "creates in selected workspace and reads history with pagination",
    async () => {
      const result = await request(201, "", "POST", { name: "  API  " });
      assert.equal(result.project.name, "API");
      assert.equal((await request(200, "?limit=1")).projects[0].id, project);
      const page = await request(200, "?offset=1&limit=1");
      assert.equal(page.total, 1);
      assert.deepEqual(page.projects, []);
      assert.equal(
        (await request(200, "/" + project)).investigations[0].title,
        "Build",
      );
    },
  );
  await t.test("updates project, archives and restores it", async () => {
    const update = await request(200, "/" + project, "PATCH", {
      name: "Backend",
      vercelProjectId: "prj_API",
      archived: true,
    });
    assert.equal(update.project.vercel_project_id, "prj_API");
    assert.ok(Date.parse(update.project.archived_at));
    assert.equal((await request(200)).total, 0);
    assert.equal(
      (await request(200, "?archived=true")).projects[0].name,
      "Backend",
    );
    assert.equal(
      (await request(200, "/" + project, "PATCH", { archived: false })).project
        .archived_at,
      null,
    );
    await request(400, "/" + project, "PATCH", { supabaseProjectRef: "../" });
  });
  await t.test(
    "foreign reads and privileged writes return 404 without changing a foreign row",
    async () => {
      await request(404, "/" + foreign);
      await request(404, "/" + foreign, "PATCH", { name: "Changed" });
      assert.equal(rows[0].name, "Private");
    },
  );
  await t.test("members can read but cannot mutate", async () => {
    role = "member";
    await request(200);
    await request(403, "", "POST", { name: "Blocked" });
    await request(403, "/" + project, "PATCH", { archived: true });
    assert.equal(rows.length, 2);
    assert.equal(rows[1].archived_at, null);
  });
});
