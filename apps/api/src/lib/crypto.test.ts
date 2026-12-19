import { test } from "node:test";
import assert from "node:assert/strict";
import { decrypt, encrypt, sha256 } from "./crypto.js";
test("credential encryption round trips with authenticated ciphertext", () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
    "base64",
  );
  const encrypted = encrypt("secret-value");
  assert.equal(decrypt(encrypted), "secret-value");
  const payload = JSON.parse(encrypted);
  payload.data = Buffer.alloc(12, 1).toString("base64");
  assert.throws(() => decrypt(JSON.stringify(payload)));
});
test("MCP token hashes are stable and one-way", () => {
  assert.equal(sha256("devai-token"), sha256("devai-token"));
  assert.notEqual(sha256("devai-token"), "devai-token");
});
test("only complete versioned authentication envelopes are accepted", () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString(
    "base64",
  );
  const data = JSON.parse(encrypt("test"));
  for (const patch of [{ v: 2 }, { tag: "" }, { iv: "" }, { data: 42 }]) {
    assert.throws(
      () => decrypt(JSON.stringify({ ...data, ...patch })),
      /Invalid credential envelope/,
    );
  }
});
