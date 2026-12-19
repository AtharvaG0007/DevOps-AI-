import { test } from "node:test";
import assert from "node:assert/strict";
import { investigate, validateFinding, openAI } from "./findings.js";
import { normalize, processNext } from "./investigation-worker.js";
import { randomUUID } from "node:crypto";
import { adminClient } from "./supabase.js";
import { encrypt } from "./crypto.js";

const proof = normalize("github", "Commit", { message: "Bearer secretvalue" });
const valid = {
  evidence_ids: [proof.id],
  confidence: 0.68,
  probable_cause: "Likely a test failure",
  interpretation: "The check failed.",
  actions: ["Inspect the test output."],
  limitations: ["No CI logs"],
};
const input = {
  kind: "build",
  question: "What failed?",
  evidence: [proof],
  gaps: ["No deployment data"],
};
test("strict findings reject unknown IDs, extra fields, invalid confidence and claims of execution", () => {
  for (const change of [
    { evidence_ids: [randomUUID()] },
    { evidence_ids: [] },
    { confidence: 1.2 },
    { confidence: "high" },
    { interpretation: "I have deployed a fix." },
    { actions: [] },
    { invented_logs: true },
  ]) {
    assert.throws(() => validateFinding({ ...valid, ...change }, [proof]));
  }
});
test("no evidence prevents provider dispatch", async () => {
  let calls = 0;
  await assert.rejects(
    investigate(
      {
        async analyze() {
          calls++;
          return valid;
        },
      },
      { ...input, evidence: [] },
    ),
    /No evidence/,
  );
  assert.equal(calls, 0);
});
test("redact credentials before persistence, retain collection gaps and cite real evidence", async () => {
  assert.doesNotMatch(proof.excerpt, /secretvalue/);
  const found = await investigate(
    {
      async analyze() {
        return { ...valid, interpretation: "password=test-credential" };
      },
    },
    input,
  );
  assert.doesNotMatch(found.interpretation, /test-credential/);
  assert.equal(found.limitations[0], input.gaps[0]);
  assert.deepEqual(found.evidence_ids, [proof.id]);
});
test("OpenAI rejects malformed content and non-OK responses", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: "bad data" } }] }),
  );
  await assert.rejects(investigate(openAI("fixture"), input), SyntaxError);
  mock.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(
    investigate(openAI("fixture"), input),
    /Provider failed/,
  );
});
test("worker refuses to analyze an unbound project and finishes against its own lease", async (t) => {
  const saved = process.env;
  process.env = {
    ...saved,
    CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
    SUPABASE_URL: "http://localhost:54321",
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
  };
  t.after(() => {
    process.env = saved;
  });
  const job = {
    id: randomUUID(),
    workspace_id: randomUUID(),
    created_by: randomUUID(),
    project_id: randomUUID(),
    kind: "database",
    question: "What failed?",
  };
  let claim = "",
    finish: any;
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.split("/").at(-1)!;
    calls.push(path);
    const payload = init.body ? JSON.parse(init.body.toString()) : null;
    switch (path) {
      case "claim_investigation":
        claim = payload.p_worker;
        return Response.json([job]);
      case "workspace_members":
        return Response.json({ role: "member" });
      case "projects":
        return Response.json({ supabase_project_ref: "unrelated" });
      case "integrations":
        return Response.json([
          { provider: "supabase", metadata: { project_ref: "configured" } },
        ]);
      case "integration_credentials":
        return Response.json({ encrypted_value: encrypt("fixture") });
      case "finish_investigation":
        finish = payload;
        return Response.json(true);
      default:
        throw new Error("Unexpected API request");
    }
  });
  assert.equal(await processNext(adminClient()), true);
  assert.equal(finish.p_worker, claim);
  assert.equal(finish.p_id, job.id);
  assert.equal(finish.p_finding, null);
  assert.match(finish.p_error, /No evidence/);
  assert.equal(calls.length, 6);
});
