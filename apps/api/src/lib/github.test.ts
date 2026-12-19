import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createInstallState,
  readInstallState,
  verifyInstall,
} from "./github.js";

test("GitHub state is bound to a browser, workspace, user, signature and expiry", (t) => {
  const workspace = randomUUID(),
    user = randomUUID(),
    secret = randomUUID();
  const state = createInstallState(workspace, user, secret);
  assert.equal(readInstallState(state, state, secret)?.workspace_id, workspace);
  assert.equal(readInstallState(state, state, secret)?.user_id, user);
  assert.equal(readInstallState(state, undefined, secret), null);
  assert.equal(readInstallState(state, state, secret + "x"), null);
  assert.equal(readInstallState(state + ".", state + ".", secret), null);
  t.mock.method(Date, "now", () => Date.parse("2099-01-01"));
  assert.equal(readInstallState(state, state, secret), null);
});

test("GitHub callback refuses another account's installation before token issuance", async (t) => {
  const keys = [
    "GITHUB_APP_ID",
    "GITHUB_APP_CLIENT_ID",
    "GITHUB_APP_CLIENT_SECRET",
  ];
  for (const key of keys) {
    const old = process.env[key];
    process.env[key] = "123";
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  const responses = [
    { access_token: "test" },
    { id: 1 },
    {
      installations: [
        {
          id: 3,
          app_id: 123,
          suspended_at: null,
          account: { id: 5, type: "User", login: "test" },
        },
      ],
    },
  ];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(responses.shift()),
  );
  assert.equal(await verifyInstall("3", "test"), false);
  assert.equal(responses.length, 0);
});
