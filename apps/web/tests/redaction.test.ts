import {describe,expect,it} from "vitest";
import {redactSensitiveText} from "../src/lib/redaction";
describe("redactSensitiveText",()=>{
 it("redacts GitHub tokens and bearer credentials",()=>{
  const secret="ghp_"+"x".repeat(40);
  const output=redactSensitiveText("Authorization: Bearer "+secret);
  expect(output).toContain("[REDACTED]");
  expect(output).not.toContain(secret);
 });
 it("redacts secret-like key/value pairs",()=>{
  const secret="sk-"+"x".repeat(32);
  const output=redactSensitiveText('api_key="'+secret+'" password='+"x".repeat(12));
  expect(output).toContain("[REDACTED]");
  expect(output).not.toContain(secret);
  expect(output).not.toContain("x".repeat(12));
 });
 it("caps diagnostic excerpts",()=>expect(redactSensitiveText("x".repeat(9000))).toHaveLength(8000));
});
