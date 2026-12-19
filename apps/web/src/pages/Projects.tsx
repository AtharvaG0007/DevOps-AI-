import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../services/api";
import { History, type InvestigationRow } from "./Pages";
import { useWorkspace } from "./Workspace";

type Project = {
  id: string;
  name: string;
  repository_full_name: string | null;
  default_branch: string | null;
  archived_at: string | null;
  vercel_project_id: string | null;
  supabase_project_ref: string | null;
};

function useQuery<T>(path: string) {
  const [result, setResult] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setResult({});
    api<T>(path, { signal })
      .then((data) => {
        if (!signal.aborted) setResult({ data });
      })
      .catch((error) => {
        if (!signal.aborted) setResult({ error: error.message });
      });
    return () => controller.abort();
  }, [path]);
  return result;
}

function RepositoryPicker({
  save,
  busy,
}: {
  save: (value: string) => void;
  busy: boolean;
}) {
  const [page, setPage] = useState(1);
  const { data, error } = useQuery<{
    repositories: { id: number; full_name: string }[];
  }>("/github/repos?page=" + page);
  return (
    <section className="panel stack">
      <h2>Connect a GitHub repository</h2>
      {error && (
        <p role="alert">
          {error} <Link to="/settings">Check GitHub settings</Link>
        </p>
      )}
      {!error && !data && <p role="status">Loading repositories…</p>}
      {data &&
        (data.repositories.length ? (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              save(String(new FormData(e.currentTarget).get("repository")));
            }}
          >
            <label className="field">
              Authorized repository
              <select required name="repository">
                {data.repositories.map((r) => (
                  <option key={r.id} value={r.full_name}>
                    {r.full_name}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={busy}>Connect repository</button>
          </form>
        ) : (
          <p>
            No repositories available. <Link to="/settings">Manage GitHub</Link>
          </p>
        ))}
      {(page > 1 || data?.repositories.length === 100) && (
        <div className="row">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button
            disabled={data?.repositories.length !== 100}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

export function Projects() {
  const { workspace } = useWorkspace();
  const [offset, setOffset] = useState(0);
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const list = useQuery<{ projects: Project[]; total: number }>(
    `/projects?archived=${archived}&limit=50&offset=${offset}`,
  );
  async function create(body: object) {
    setBusy(true);
    setError("");
    try {
      const { project } = await api<{ project: Project }>("/projects", {
        method: "POST",
        body: JSON.stringify(body),
      });
      navigate("/projects/" + project.id);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <header className="row between">
        <h1>Projects</h1>
        <button
          onClick={() => {
            setOffset(0);
            setArchived(!archived);
          }}
        >
          {archived ? "Show active" : "Show archived"}
        </button>
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!archived && workspace.role !== "member" && (
        <div className="split">
          <section className="panel stack">
            <h2>Create a project</h2>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void create({
                  name: new FormData(e.currentTarget).get("name"),
                });
              }}
            >
              <label className="field">
                Project name
                <input name="name" required maxLength={120} />
              </label>
              <button className="button-primary" disabled={busy}>
                Create project
              </button>
            </form>
          </section>
          <RepositoryPicker
            busy={busy}
            save={(repositoryFullName) => create({ repositoryFullName })}
          />
        </div>
      )}
      <section className="panel stack">
        <h2>{archived ? "Archived projects" : "Active projects"}</h2>
        {list.error && (
          <p role="alert" className="error">
            {list.error}
          </p>
        )}
        {!list.error && !list.data && <p role="status">Loading projects…</p>}
        {list.data?.projects.map((p) => (
          <div key={p.id} className="line row between">
            <Link to={"/projects/" + p.id}>{p.name}</Link>
            <code>
              {p.repository_full_name || "No repository"} {p.default_branch}
            </code>
          </div>
        ))}
        {list.data && !list.data.projects.length && <p>No projects here yet</p>}
        {list.data && list.data.total > 50 && (
          <div className="row">
            <button disabled={!offset} onClick={() => setOffset(offset - 50)}>
              Previous
            </button>
            <button
              disabled={offset + 50 >= list.data.total}
              onClick={() => setOffset(offset + 50)}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function ProviderSelect({
  provider,
  value,
  name,
}: {
  provider: string;
  value: string | null;
  name: string;
}) {
  const { data, error } = useQuery<{
    projects: { id: string; name: string }[];
  }>("/" + provider + "/projects");
  return (
    <label className="field">
      {provider === "vercel" ? "Vercel" : "Supabase"} project
      <select name={name} defaultValue={value || ""}>
        <option value="">Unassigned</option>
        {value && !data?.projects.some((p) => p.id === value) && (
          <option value={value}>{value}</option>
        )}
        {data?.projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {p.id}
          </option>
        ))}
      </select>
      {error && (
        <small>
          Unable to discover projects. Check your integration settings.
        </small>
      )}
    </label>
  );
}

function RepositoryContext({ name }: { name: string }) {
  const path =
    "/github/repos/" + name.split("/").map(encodeURIComponent).join("/");
  const commits = useQuery<{ commits: { sha: string; message: string }[] }>(
    path + "/commits",
  );
  const branches = useQuery<{ branches: { name: string }[] }>(
    path + "/branches",
  );
  return (
    <section className="panel stack">
      <h2>Repository context</h2>
      {(commits.error || branches.error) && (
        <p role="alert">{commits.error || branches.error}</p>
      )}
      {branches.data && (
        <p>
          Branches{" "}
          <code>
            {branches.data.branches.map((b) => b.name).join(", ") || "None"}
          </code>
        </p>
      )}
      {commits.data?.commits.slice(0, 5).map((c) => (
        <div key={c.sha} className="line">
          <code>{c.sha.slice(0, 7)}</code> {c.message.split("\n")[0]}
        </div>
      ))}
      {commits.data && !commits.data.commits.length && <p>No commits</p>}
    </section>
  );
}

type Deployment = {
  id: string;
  projectId: string;
  name: string;
  state: string;
  createdAt: number;
  branch?: string;
  commitSha?: string;
  commitMessage?: string;
};
type DeploymentDetail = Pick<
  Deployment,
  "id" | "projectId" | "name" | "createdAt"
> & {
  readyState: string;
  url?: string | null;
  errorMessage?: string | null;
};
type BuildEvent = {
  date?: number;
  created?: number;
  type?: string;
  level?: string;
  text?: string | null;
};

function BuildEvents({ path }: { path: string }) {
  const { data, error } = useQuery<{ events: BuildEvent[] }>(path);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading build events…</p>;
  if (!data.events.length)
    return <p>No build events are available for this deployment</p>;
  return (
    <section aria-label="Build events" className="stack">
      {data.events.map((event, index) => {
        const timestamp = event.date ?? event.created;
        return (
          <div key={index}>
            <small>
              {timestamp ? new Date(timestamp).toLocaleString() : ""}{" "}
              {event.level || event.type || "Build event"}
            </small>
            {event.text && <pre>{event.text}</pre>}
          </div>
        );
      })}
    </section>
  );
}

function DeploymentInfo({ row }: { row: Deployment }) {
  const [showEvents, setShowEvents] = useState(false);
  const path = "/vercel/deployments/" + encodeURIComponent(row.id);
  const scope = "?projectId=" + encodeURIComponent(row.projectId);
  const { data, error } = useQuery<{ deployment: DeploymentDetail }>(
    path + scope,
  );
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading deployment…</p>;
  const d = data.deployment;
  if (d.id !== row.id || d.projectId !== row.projectId)
    return <p role="alert">Deployment does not match this project</p>;
  return (
    <section className="stack">
      <h3>
        {d.name} · {d.readyState}
      </h3>
      {d.url && <code>{d.url}</code>}
      {row.commitMessage && <p>{row.commitMessage}</p>}
      {d.errorMessage && <p className="error">{d.errorMessage}</p>}
      <button
        aria-expanded={showEvents}
        onClick={() => setShowEvents(!showEvents)}
      >
        {showEvents ? "Hide build events" : "View build events"}
      </button>
      {showEvents && <BuildEvents path={path + "/events" + scope} />}
    </section>
  );
}

function Deployments({ projectId }: { projectId: string }) {
  const [selected, setSelected] = useState<string>();
  const { data, error } = useQuery<{ deployments: Deployment[] }>(
    "/vercel/deployments?projectId=" + encodeURIComponent(projectId),
  );
  const rows = data?.deployments.filter((row) => row.projectId === projectId);
  return (
    <section className="panel stack">
      <h2>Vercel deployments</h2>
      {error && (
        <p role="alert">
          {error} <Link to="/settings">Check Vercel settings</Link>
        </p>
      )}
      {!error && !rows && <p role="status">Loading deployments…</p>}
      {rows?.length === 0 && (
        <p>No deployments found for this Vercel project</p>
      )}
      {rows?.map((row) => (
        <div key={row.id} className="line stack">
          <div className="row between">
            <span className={row.state === "ERROR" ? "error" : ""}>
              {row.state}
            </span>
            <time>{new Date(row.createdAt).toLocaleString()}</time>
            <code>
              {row.branch} {row.commitSha?.slice(0, 7)}
            </code>
            <button
              aria-expanded={selected === row.id}
              onClick={() =>
                setSelected(selected === row.id ? undefined : row.id)
              }
            >
              {selected === row.id ? "Close" : "Inspect"} {row.id}
            </button>
          </div>
          {selected === row.id && <DeploymentInfo row={row} />}
        </div>
      ))}
    </section>
  );
}

export function ProjectDetails() {
  const { id } = useParams();
  const { workspace } = useWorkspace();
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Project>();
  const path = "/projects/" + encodeURIComponent(id || "");
  const { data, error: readError } = useQuery<{
    project: Project;
    investigations: InvestigationRow[];
  }>(path + "?limit=50&offset=" + offset);
  const project = saved?.id === id ? saved : data?.project;
  async function patch(body: object) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ project: Project }>(path, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setSaved(result.project);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void patch({
      name: form.get("name"),
      vercelProjectId: form.get("vercelProjectId") || null,
      supabaseProjectRef: form.get("supabaseProjectRef") || null,
    });
  }
  if (readError)
    return (
      <p role="alert" className="error">
        {readError}
      </p>
    );
  if (!project || !data) return <p role="status">Loading project…</p>;
  return (
    <div className="stack">
      <Link to="/projects">All projects</Link>
      <header className="row between">
        <h1>{project.name}</h1>
        {!project.archived_at && (
          <Link
            className="button button-primary"
            to={"/investigations/new?projectId=" + project.id}
          >
            New investigation
          </Link>
        )}
      </header>
      <code>
        {project.repository_full_name || "No repository"}{" "}
        {project.default_branch}
      </code>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {saved && !error && <p role="status">Project saved</p>}
      {workspace.role !== "member" && (
        <>
          <form className="panel stack" onSubmit={submit}>
            <label className="field">
              Project name
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={project.name}
              />
            </label>
            <div className="split">
              <ProviderSelect
                provider="vercel"
                name="vercelProjectId"
                value={project.vercel_project_id}
              />
              <ProviderSelect
                provider="supabase"
                name="supabaseProjectRef"
                value={project.supabase_project_ref}
              />
            </div>
            <div className="row">
              <button disabled={busy}>Save changes</button>
              <button
                disabled={busy}
                type="button"
                onClick={() => patch({ archived: !project.archived_at })}
              >
                {project.archived_at ? "Restore" : "Archive"}
              </button>
            </div>
          </form>
          {!project.repository_full_name && (
            <RepositoryPicker
              busy={busy}
              save={(repositoryFullName) => patch({ repositoryFullName })}
            />
          )}
        </>
      )}
      {project.vercel_project_id && (
        <Deployments
          key={project.vercel_project_id}
          projectId={project.vercel_project_id}
        />
      )}
      <section className="panel stack">
        <h2>Investigation history</h2>
        <History rows={data.investigations} />
        {(offset > 0 || data.investigations.length === 50) && (
          <div className="row">
            <button disabled={!offset} onClick={() => setOffset(offset - 50)}>
              Previous
            </button>
            <button
              disabled={data.investigations.length < 50}
              onClick={() => setOffset(offset + 50)}
            >
              Next
            </button>
          </div>
        )}
      </section>
      {project.repository_full_name && (
        <RepositoryContext name={project.repository_full_name} />
      )}
    </div>
  );
}
