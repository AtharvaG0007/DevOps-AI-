import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../services/api";

const labels = {
  github: "GitHub",
  openai: "OpenAI",
  vercel: "Vercel",
  supabase: "Supabase",
};
type Provider = keyof typeof labels;
type Health = {
  provider: Provider;
  status: "verified" | "disconnected" | "unavailable";
};
type Token = {
  id: string;
  name: string;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
};
type Project = { id: string; name: string };

async function install() {
  const { url } = await api<{ url: string }>("/github/install");
  if (new URL(url).origin !== "https://github.com")
    throw new Error("Invalid GitHub redirect.");
  window.location.assign(url);
}

export function GitHubInstallBridge() {
  useEffect(() => {
    function click(event: MouseEvent) {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest('a[href$="/github/install"]')
      )
        return;
      event.preventDefault();
      install().catch((err) => window.alert(err.message));
    }
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);
  return null;
}

export function Settings() {
  const [query] = useSearchParams();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(
    query.has("integration_error")
      ? "GitHub connection failed. Check account access and app authorization."
      : "",
  );
  const [admin, setAdmin] = useState(false);
  const [providers, setProviders] = useState<Health[]>([]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [newToken, setNewToken] = useState("");
  const [name, setName] = useState("");
  const [provider, setProvider] =
    useState<Exclude<Provider, "github">>("openai");
  const [apiKey, setKey] = useState("");
  const [teamId, setTeam] = useState("");
  const [projectRef, setRef] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController(),
      init = { signal: controller.signal };
    setProviders([]);
    const fail = (e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    };
    api<{ providers: Health[] }>("/integrations/health", init)
      .then((data) => setProviders(data.providers))
      .catch(fail);
    api<{ role: string }>("/settings", init)
      .then(async (data) => {
        const allowed = ["owner", "admin"].includes(data.role);
        setAdmin(allowed);
        if (allowed)
          setTokens(
            (await api<{ tokens: Token[] }>("/mcp-tokens", init)).tokens,
          );
      })
      .catch(fail);
    return () => controller.abort();
  }, [reload]);
  async function run(
    task: () => Promise<void>,
    message: string,
    refresh = true,
  ) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await task();
      setNotice(message);
      if (refresh) setReload((i) => i + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  function clearKey() {
    setProjects([]);
    setKey("");
    setRef("");
  }
  function disconnect(p: Provider) {
    if (!window.confirm("Disconnect " + labels[p] + " for this workspace?"))
      return;
    void run(
      async () => {
        await api(
          p === "github"
            ? "/github/connection"
            : "/settings/credentials?provider=" + p,
          { method: "DELETE" },
        );
      },
      p === "github"
        ? "Disconnected. Uninstall the app in GitHub to revoke access."
        : "Credential removed.",
    );
  }
  return (
    <div className="stack">
      <div className="row">
        <h1>Connections & AI</h1>
        <Link to="/workspace">Workspace and profile</Link>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p role="status">{notice}</p>
      <section className="panel stack">
        <div className="row">
          <h2>Provider access</h2>
          <button
            className="button"
            disabled={busy}
            onClick={() => {
              setError("");
              setReload((i) => i + 1);
            }}
          >
            Check again
          </button>
        </div>
        {!providers.length && !error && <p>Checking provider access…</p>}
        {providers.map(({ provider: p, status }) => (
          <div className="row" key={p}>
            <strong>{labels[p]}</strong>
            <span className="muted">
              {status === "verified"
                ? "Verified"
                : status === "disconnected"
                  ? "Not connected"
                  : "Verification unavailable"}
            </span>
            {admin && p === "github" && status !== "verified" && (
              <button
                className="button"
                disabled={busy}
                onClick={() => void run(install, "", false)}
              >
                Install GitHub App
              </button>
            )}
            {admin && status !== "disconnected" && (
              <button
                className="button"
                disabled={busy}
                onClick={() => disconnect(p)}
              >
                Disconnect {labels[p]}
              </button>
            )}
          </div>
        ))}
      </section>
      {admin && (
        <>
          <form
            className="panel stack"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api("/settings/credentials", {
                  method: "POST",
                  body: JSON.stringify({
                    provider,
                    apiKey,
                    teamId,
                    projectRef,
                  }),
                });
                clearKey();
              }, "Credential verified and saved.");
            }}
          >
            <h2>Add or replace credentials</h2>
            <label className="field">
              Provider
              <select
                disabled={busy}
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value as typeof provider);
                  clearKey();
                  setTeam("");
                }}
              >
                <option value="openai">OpenAI</option>
                <option value="vercel">Vercel</option>
                <option value="supabase">Supabase</option>
              </select>
            </label>
            <label className="field">
              {provider === "openai"
                ? "API key"
                : provider === "supabase"
                  ? "Management access token"
                  : "Access token"}
              <input
                type="password"
                autoComplete="off"
                required
                minLength={12}
                maxLength={500}
                disabled={busy}
                value={apiKey}
                onChange={(e) => {
                  clearKey();
                  setKey(e.target.value);
                }}
              />
            </label>
            {provider === "vercel" && (
              <label className="field">
                Team ID (optional)
                <input
                  value={teamId}
                  disabled={busy}
                  onChange={(e) => setTeam(e.target.value)}
                />
              </label>
            )}
            {provider === "supabase" && (
              <>
                <button
                  type="button"
                  className="button"
                  disabled={busy || apiKey.length < 12}
                  onClick={() =>
                    void run(
                      async () => {
                        const data = await api<{ projects: Project[] }>(
                          "/supabase/discover",
                          { method: "POST", body: JSON.stringify({ apiKey }) },
                        );
                        if (!data.projects.length)
                          throw new Error("No accessible projects found.");
                        setProjects(data.projects);
                      },
                      "Select a project to share with this workspace.",
                      false,
                    )
                  }
                >
                  List accessible projects
                </button>
                <label className="field">
                  Project
                  <select
                    value={projectRef}
                    disabled={busy}
                    required
                    onChange={(e) => setRef(e.target.value)}
                  >
                    <option value="">Select a project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.id})
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <button
              className="button button-primary"
              disabled={
                busy ||
                apiKey.length < 12 ||
                (provider === "supabase" && !projectRef)
              }
            >
              Verify and save
            </button>
          </form>
          <section className="panel stack">
            <h2>MCP access tokens</h2>
            <p className="muted">
              These tokens grant read access to workspace diagnostics for 90
              days.
            </p>
            {newToken ? (
              <div className="stack">
                <label className="field">
                  Copy now. This token is only shown once.
                  <input
                    readOnly
                    autoComplete="off"
                    value={newToken}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <button className="button" onClick={() => setNewToken("")}>
                  Dismiss token
                </button>
              </div>
            ) : (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const data = await api<{ token: string }>("/mcp-tokens", {
                      method: "POST",
                      body: JSON.stringify({ name }),
                    });
                    setNewToken(data.token);
                    setName("");
                  }, "Token created.");
                }}
              >
                <label className="field">
                  Client name
                  <input
                    value={name}
                    required
                    maxLength={60}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <button className="button" disabled={busy || !name.trim()}>
                  Create token
                </button>
              </form>
            )}
            {!tokens.length && <p className="muted">No tokens issued.</p>}
            {tokens.map((t) => {
              const expired =
                t.expires_at && Date.parse(t.expires_at) <= Date.now();
              return (
                <div className="row" key={t.id}>
                  <strong>{t.name}</strong>
                  <span>
                    {t.revoked_at
                      ? "Revoked"
                      : expired
                        ? "Expired"
                        : t.expires_at
                          ? "Expires " +
                            new Date(t.expires_at).toLocaleDateString()
                          : "No expiry"}
                  </span>
                  <span className="muted">
                    {t.last_used_at
                      ? "Last used " +
                        new Date(t.last_used_at).toLocaleDateString()
                      : "Never used"}
                  </span>
                  {!t.revoked_at && !expired && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm("Revoke access for " + t.name + "?"))
                          void run(async () => {
                            await api(
                              "/mcp-tokens?id=" + encodeURIComponent(t.id),
                              { method: "DELETE" },
                            );
                            setNewToken("");
                          }, "Token revoked.");
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
