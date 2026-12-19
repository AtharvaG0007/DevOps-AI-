import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
function key() {
  const raw =
    process.env.CREDENTIAL_ENCRYPTION_KEY ??
    process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw) throw new Error("Credential encryption is not configured.");
  const b = Buffer.from(raw, "base64");
  if (b.length !== 32)
    throw new Error("CREDENTIAL_ENCRYPTION_KEY must be base64 for 32 bytes.");
  return b;
}
export function encrypt(value: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(), iv),
    data = Buffer.concat([c.update(value), c.final()]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString("base64"),
    tag: c.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  });
}
export function decrypt(payload: string) {
  const p = JSON.parse(payload);
  if (
    p?.v !== 1 ||
    typeof p.iv !== "string" ||
    typeof p.tag !== "string" ||
    typeof p.data !== "string"
  )
    throw Error("Invalid credential envelope");
  const iv = Buffer.from(p.iv, "base64"),
    tag = Buffer.from(p.tag, "base64");
  if (iv.length !== 12 || tag.length !== 16)
    throw Error("Invalid credential envelope");
  const d = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  return Buffer.concat([
    d.update(Buffer.from(p.data, "base64")),
    d.final(),
  ]).toString();
}
export const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");
