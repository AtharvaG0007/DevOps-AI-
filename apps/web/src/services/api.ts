import { createSupabaseBrowserClient } from "../lib/supabase/client";

export function apiBase(value: string | undefined, origin: string) {
  const local = ["localhost", "127.0.0.1", "[::1]"];
  const fallback = local.includes(new URL(origin).hostname)
    ? "http://localhost:5000/api/v1"
    : "/api/v1";
  const raw = value?.trim() || fallback;
  const url = new URL(raw, origin);
  if (
    (!raw.startsWith("/") && !/^https?:\/\//.test(raw)) ||
    (raw.startsWith("/") && url.origin !== origin) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(local.includes(url.hostname) && url.protocol === "http:")) ||
    !url.pathname.replace(/\/+$/, "").endsWith("/api/v1")
  ) {
    throw new Error(
      "Check VITE_API_URL. Use an HTTPS API endpoint ending in /api/v1.",
    );
  }
  return url.href.replace(/\/+$/, "");
}

const selection = "devops.workspace";

export function selectedWorkspace() {
  return sessionStorage.getItem(selection);
}

export function selectWorkspace(id?: string) {
  if (id) sessionStorage.setItem(selection, id);
  else sessionStorage.removeItem(selection);
}

export async function api<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  // Freeze the selected tenant before any awaited operation.
  const base = apiBase(import.meta.env.VITE_API_URL, location.origin);
  const workspace = selectedWorkspace();
  const {
    data: { session },
    error,
  } = await createSupabaseBrowserClient().auth.getSession();
  if (error || !session)
    throw new Error("Your session expired. Please sign in again.");
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  headers.set("Authorization", `Bearer ${session.access_token}`);
  if (workspace) headers.set("X-Workspace-Id", workspace);
  const response = await fetch(base + path, {
    ...init,
    headers,
    credentials: "include",
    redirect: "error",
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body?.error === "string" ? body.error : body?.error?.message;
    throw new Error(message || `Request failed (${response.status})`);
  }
  if (body === null)
    throw new Error("Unexpected API response. Check VITE_API_URL.");
  return body;
}
