import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { api } from "../services/api";
import { useWorkspace } from "./Workspace";

export type InvestigationRow = {
  id: string;
  title: string;
  status: string;
  created_at: string;
};
export function History({ rows }: { rows: InvestigationRow[] }) {
  if (!rows.length) return <p className="muted">No investigations yet</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Investigation</th>
            <th>Status</th>
            <th>Started</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <Link to={"/investigations/" + row.id}>{row.title}</Link>
              </td>
              <td>
                <span className={row.status === "failed" ? "error" : ""}>
                  {row.status}
                </span>
              </td>
              <td>
                <time dateTime={row.created_at}>
                  {new Date(row.created_at).toLocaleString()}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type DashboardData = {
  projectCount: number;
  investigationCount: number;
  failedCount: number;
  recentInvestigations: InvestigationRow[];
  projectHealth: {
    id: string;
    name: string;
    lastInvestigationStatus: string | null;
    lastInvestigationAt: string | null;
  }[];
  recentActivity: {
    action: string;
    resource_type: string;
    created_at: string;
  }[];
  notifications: {
    id: string;
    message: string;
    created_at: string;
    read_at: string | null;
  }[];
};
type Health = { providers: { provider: string; status: string }[] };

export function Dashboard() {
  const { workspace } = useWorkspace();
  const [data, setData] = useState<DashboardData>();
  const [health, setHealth] = useState<Health | null>();
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    api<DashboardData>("/dashboard", { signal })
      .then(setData)
      .catch((e) => {
        if (!signal.aborted) setError(e.message);
      });
    api<Health>("/integrations/health", { signal })
      .then(setHealth)
      .catch(() => {
        if (!signal.aborted) setHealth(null);
      });
    return () => controller.abort();
  }, [revision]);

  if (error)
    return (
      <div className="row">
        <p role="alert" className="error">
          {error}
        </p>
        <button onClick={() => reload((x) => x + 1)}>Retry</button>
      </div>
    );
  if (!data) return <p role="status">Loading overview…</p>;
  return (
    <div className="stack">
      <header className="row between">
        <h1>{workspace.name}</h1>
        <Link
          className="button button-primary"
          to={data.projectCount ? "/investigations/new" : "/projects"}
        >
          {data.projectCount ? "New investigation" : "Add a project"}{" "}
          <ArrowRight />
        </Link>
      </header>
      <dl className="metrics panel">
        <div>
          <dt>Projects</dt>
          <dd>{data.projectCount}</dd>
        </div>
        <div>
          <dt>Investigations</dt>
          <dd>{data.investigationCount}</dd>
        </div>
        <div>
          <dt>Failed investigations</dt>
          <dd className={data.failedCount ? "error" : ""}>
            {data.failedCount}
          </dd>
        </div>
      </dl>
      {data.notifications.length > 0 && (
        <section className="panel stack">
          <h2>Notifications</h2>
          {data.notifications.map((n) => (
            <p className="line" key={n.id}>
              {n.message}{" "}
              <small>{new Date(n.created_at).toLocaleString()}</small>
            </p>
          ))}
        </section>
      )}
      <section className="panel stack">
        <h2>Recent investigations</h2>
        <History rows={data.recentInvestigations} />
      </section>
      <div className="split">
        <section className="panel stack">
          <h2>Project health</h2>
          <small>Latest investigation status for recent projects</small>
          {data.projectHealth.map((p) => (
            <div className="row line between" key={p.id}>
              <Link to={"/projects/" + p.id}>{p.name}</Link>
              <span>{p.lastInvestigationStatus || "No investigations"}</span>
            </div>
          ))}
          {!data.projectHealth.length && (
            <p className="muted">No active projects</p>
          )}
          <Link to="/projects">
            View projects <ArrowRight />
          </Link>
        </section>
        <section className="panel stack">
          <h2>Integrations</h2>
          {health === undefined ? (
            <p role="status">Checking providers…</p>
          ) : !health ? (
            <p>Connection checks unavailable</p>
          ) : (
            health.providers.map((p) => (
              <div key={p.provider} className="row line between">
                <span>{p.provider}</span>
                <span>{p.status === "verified" ? "Verified" : p.status}</span>
              </div>
            ))
          )}
          <Link to="/settings">
            Manage integrations <ArrowRight />
          </Link>
        </section>
      </div>
      <section className="panel stack">
        <h2>Recent activity</h2>
        {data.recentActivity.map((a, i) => (
          <div key={i} className="line row between">
            <span>
              {a.action.replaceAll("_", " ")} · {a.resource_type}
            </span>
            <time dateTime={a.created_at}>
              {new Date(a.created_at).toLocaleString()}
            </time>
          </div>
        ))}
        {!data.recentActivity.length && (
          <p className="muted">No recorded activity</p>
        )}
      </section>
    </div>
  );
}
