import "dotenv/config";
import { setTimeout as sleep } from "node:timers/promises";
import { adminClient } from "./lib/supabase.js";
import { processNext } from "./lib/investigation-worker.js";

const db = adminClient();
if (
  Buffer.from(
    process.env.CREDENTIAL_ENCRYPTION_KEY ??
      process.env.CREDENTIALS_ENCRYPTION_KEY ??
      "",
    "base64",
  ).length !== 32
)
  throw new Error("Set the same encryption key in the API and worker.");
let draining = false;
process.on("SIGTERM", () => {
  draining = true;
});
process.on("SIGINT", () => {
  draining = true;
});
while (!draining) {
  try {
    if (!(await processNext(db))) await sleep(3000);
  } catch {
    console.error(
      "Investigation queue unavailable or lease lost. Retrying in 10 seconds.",
    );
    await sleep(10000);
  }
}
