import assert from "node:assert/strict";
import { test } from "node:test";
import {
  redact,
  supabaseLogs,
  supabaseProjects,
  vercelDeployments,
  vercelEvents,
  vercelProjects,
} from "./integrations.js";

test("Vercel evidence requires the selected project, scopes to team and bounds provider access", async (t) => {
  const row = {
    uid: "dpl_1",
    state: "ERROR",
    createdAt: 1,
    name: "site",
    projectId: "prj_1",
  };
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.origin, "https://api.vercel.com");
    assert.equal(url.searchParams.get("projectId"), "prj_1");
    assert.equal(url.searchParams.get("teamId"), "team_1");
    assert.equal(url.searchParams.get("limit"), "20");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal);
    return Response.json({
      deployments: [row, { ...row, projectId: "prj_2" }],
    });
  });
  assert.deepEqual(await vercelDeployments("test", 100, "team_1", "prj_1"), [
    row,
  ]);
});
test("Provider denials, unsafe path components and incompatible responses fail closed", async (t) => {
  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("private", { status: 403 }),
  );
  await assert.rejects(vercelEvents("test", ".."));
  await assert.rejects(supabaseLogs("test", "../another-project"));
  assert.equal(fetchMock.mock.callCount(), 0);
  await assert.rejects(vercelProjects("test"), /Provider request failed/);
  fetchMock.mock.mockImplementation(async () =>
    Response.json({ invalid: true }),
  );
  await assert.rejects(vercelDeployments("test"));
});
test("Only project id and name leave Supabase discovery. Log rows remove secrets and query strings", async (t) => {
  const ref = "abcdefghijklmnopqrst";
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.origin, "https://api.supabase.com");
    if (url.pathname === "/v1/projects")
      return Response.json([
        { name: "db", id: ref, database: { host: "private" } },
      ]);
    assert.equal(
      url.pathname,
      "/v1/projects/" + ref + "/analytics/endpoints/logs",
    );
    return Response.json({
      result: [
        {
          event_message: "password=private",
          request_path: "/api?code=private",
          extra: "private",
        },
      ],
    });
  });
  assert.deepEqual(await supabaseProjects("test"), [{ id: ref, name: "db" }]);
  assert.deepEqual(await supabaseLogs("test", ref), [
    { event_message: "password=[REDACTED]", request_path: "/api" },
  ]);
});
test("Diagnostic output drops nested Vercel metadata and redacts conventional credential forms", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json([{ text: "Bearer private", payload: { secret: "private" } }]),
  );
  assert.deepEqual(await vercelEvents("test", "dpl_1"), [
    { text: "Bearer [REDACTED]" },
  ]);
  for (const sample of [
    "postgres://user:private@example.com",
    "API_KEY=private",
    "ghp_private123",
    "sbp_private123",
    "?token=private",
    "Authorization: Basic private",
  ]) {
    assert.doesNotMatch(redact(sample), /private/);
  }
});
