import { afterEach, expect, test, vi } from "vitest";
import { configurationError } from "../src/lib/supabase/client";
import { api, apiBase, selectWorkspace } from "../src/services/api";

const getSession = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/supabase/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/supabase/client")>()),
  createSupabaseBrowserClient: () => ({ auth: { getSession } }),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("detects missing settings, insecure auth URLs and private keys without revealing values", () => {
  expect(configurationError()).toContain("VITE_SUPABASE_URL");
  expect(configurationError("http://example.org", "demo")).toContain(
    "VITE_SUPABASE_URL",
  );
  expect(configurationError("http://127.0.0.1:54321", "demo")).toBeNull();
  expect(
    configurationError("https://example.org", "sb_secret_example"),
  ).toContain("rotate");
  const payload = btoa(JSON.stringify({ role: "service_role" }));
  expect(
    configurationError("https://example.org", "e30." + payload + ".test"),
  ).toContain("anon");
});

test("keeps deployed requests same-origin by default and rejects insecure or malformed API settings", () => {
  const origin = "https://app.example.org";
  expect(apiBase(undefined, origin)).toBe(origin + "/api/v1");
  expect(apiBase("https://api.example.org/api/v1/", origin)).toBe(
    "https://api.example.org/api/v1",
  );
  for (const value of [
    "http://example.org/api/v1",
    "https://user@example.org/api/v1",
    "//example.org/api/v1",
    "https://api.example.org",
  ]) {
    expect(() => apiBase(value, origin)).toThrow();
  }
});

function setup() {
  const values = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: values.get.bind(values),
    setItem: values.set.bind(values),
    removeItem: values.delete.bind(values),
  });
  vi.stubGlobal("location", { origin: "https://app.example.org" });
  vi.stubEnv("VITE_API_URL", "/api/v1");
  const request = vi.fn().mockResolvedValue(new Response('{"ok":true}'));
  vi.stubGlobal("fetch", request);
  return request;
}

test("workspace rename preserves the selected workspace across an asynchronous session lookup", async () => {
  const request = setup();
  getSession.mockResolvedValue({
    data: { session: { access_token: "test-session" } },
  });
  selectWorkspace("one");
  const pending = api("/workspaces", {
    method: "PATCH",
    body: JSON.stringify({ name: "Renamed" }),
  });
  selectWorkspace("two");
  await pending;
  const [url, init] = request.mock.calls[0];
  expect(url).toBe("https://app.example.org/api/v1/workspaces");
  expect(init.headers.get("X-Workspace-Id")).toBe("one");
  expect(init.headers.get("Authorization")).toBe("Bearer test-session");
  expect(init.redirect).toBe("error");
});

test("missing sessions prevent API calls", async () => {
  const request = setup();
  getSession.mockResolvedValue({ data: { session: null } });
  await expect(api("/projects")).rejects.toThrow("session expired");
  expect(request).not.toHaveBeenCalled();
});
