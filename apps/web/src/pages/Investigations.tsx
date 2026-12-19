import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api } from "../services/api";

type Project = { id: string; name: string };
type Finding = {
  probable_cause: string;
  interpretation: string;
  confidence: number;
  actions: string[];
  limitations: string[];
  evidence_ids: string[];
};
type Details = {
  investigation: {
    id: string;
    status: string;
    question: string;
    kind: string | null;
    feedback: string | null;
    resolved_at: string | null;
    failure_reason: string | null;
  };
  diagnosis: {
    likely_cause: string;
    explanation: string;
    recommended_steps: string[];
    confidence: number;
  } | null;
  evidence: {
    id: string;
    label: string;
    source: string;
    excerpt: string;
    source_url: string | null;
  }[];
  events: { id: string; event: string; created_at: string }[];
  finding: Finding | null;
};
const types = {
  deployment: "Deployment failure",
  build: "Build failure",
  runtime: "Runtime error",
  repository: "Repository",
  configuration: "Configuration",
  database: "Database connectivity",
};
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Request failed. Try again.";

export function NewInvestigation() {
  const [params] = useSearchParams();
  const [projects, setProjects] = useState<Project[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    let stopped = false;
    async function load() {
      const all: Project[] = [];
      while (!stopped) {
        const page = await api<{ projects: Project[] }>(
          "/projects?limit=100&offset=" + all.length,
        );
        all.push(...page.projects);
        if (page.projects.length < 100) break;
      }
      if (!stopped) setProjects(all);
    }
    load().catch((e) => {
      if (!stopped) setError(message(e));
    });
    return () => {
      stopped = true;
    };
  }, []);
  return (
    <section className="stack">
      <h1>Investigate an issue</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!projects ? (
        !error && <p>Loading projects…</p>
      ) : !projects.length ? (
        <p>
          <Link to="/projects">Create a project</Link> before starting an
          investigation.
        </p>
      ) : (
        <form
          className="panel stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              const result = await api<{ id: string }>("/investigations", {
                method: "POST",
                body: JSON.stringify(Object.fromEntries(form)),
              });
              navigate("/investigations/" + result.id);
            } catch (e) {
              setError(message(e));
              setBusy(false);
            }
          }}
        >
          <label className="field">
            Project
            <select
              required
              name="projectId"
              defaultValue={params.get("projectId") ?? ""}
            >
              <option value="">Select a project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Investigation type
            <select name="kind">
              {Object.entries(types).map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            What happened?
            <textarea
              name="question"
              minLength={8}
              maxLength={2000}
              required
              rows={6}
            />
          </label>
          <p className="muted">
            Your description and project evidence are sent to OpenAI using your
            workspace key. Leave out secrets and personal data.
          </p>
          <div>
            <button className="button button-primary" disabled={busy}>
              {busy ? "Submitting…" : "Start investigation"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function Investigation() {
  const { id } = useParams();
  const [data, setData] = useState<Details>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let stopped = false,
      timer: number | undefined;
    setError("");
    async function load() {
      try {
        const result = await api<Details>("/investigations/" + id);
        if (stopped) return;
        setData(result);
        if (["queued", "running"].includes(result.investigation.status))
          timer = window.setTimeout(load, 4000);
      } catch (e) {
        if (!stopped) setError(message(e));
      }
    }
    load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [id, refresh]);
  if (!data || data.investigation.id !== id)
    return error ? (
      <div role="alert">
        {error} <button onClick={() => setRefresh((n) => n + 1)}>Retry</button>
      </div>
    ) : (
      <p>Loading investigation…</p>
    );
  const { investigation: item, diagnosis, finding, evidence, events } = data;
  const result =
    finding ??
    (diagnosis && {
      probable_cause: diagnosis.likely_cause,
      interpretation: diagnosis.explanation,
      confidence: diagnosis.confidence,
      actions: diagnosis.recommended_steps,
      limitations: ["Historical diagnosis without evidence citations."],
      evidence_ids: [] as string[],
    });
  return (
    <article className="stack">
      <div className="row between">
        <h1>Investigation</h1>
        <span role="status">{item.resolved_at ? "Resolved" : item.status}</span>
      </div>
      <section className="panel stack">
        <strong>{item.kind ?? "Issue"}</strong>
        <p>{item.question}</p>
        {events.length > 0 && (
          <ol>
            {events.map((event) => (
              <li key={event.id}>
                {event.event} · {new Date(event.created_at).toLocaleString()}
              </li>
            ))}
          </ol>
        )}
        {item.status === "queued" && (
          <p>Waiting for an investigation worker. You can return here later.</p>
        )}
        {item.status === "running" && (
          <p>Checking connected sources. This view updates automatically.</p>
        )}
        {item.status === "failed" && (
          <p role="alert" className="error">
            {item.failure_reason ?? "Investigation failed."}
          </p>
        )}
      </section>
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          <button onClick={() => setRefresh((n) => n + 1)}>Refresh</button>
        </p>
      )}
      {result && (
        <section className="panel stack">
          <h2>Probable cause</h2>
          <p>{result.probable_cause}</p>
          <h3>
            AI interpretation · {Math.round(result.confidence * 100)}%
            confidence
          </h3>
          <p>{result.interpretation}</p>
          <h3>Recommended checks</h3>
          <p>No changes have been made.</p>
          <ol>
            {result.actions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
          <h3>Limitations</h3>
          <ul>
            {result.limitations.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      )}
      {evidence.length > 0 && (
        <section className="panel stack">
          <h2>Collected evidence</h2>
          {evidence.map((e) => (
            <details key={e.id}>
              <summary>
                {e.source} · {e.label}
                {result?.evidence_ids.includes(e.id) ? " · Cited" : ""}
              </summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {e.excerpt}
              </pre>
              {e.source_url &&
                /^https:\/\/(github\.com|vercel\.com)\//.test(e.source_url) && (
                  <a href={e.source_url} target="_blank" rel="noreferrer">
                    Open source
                  </a>
                )}
            </details>
          ))}
        </section>
      )}
      {item.status === "completed" && (
        <form
          className="panel stack"
          onChange={() => setSaved(false)}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const feedback = String(form.get("feedback") ?? "").trim();
            setBusy(true);
            setError("");
            setSaved(false);
            try {
              await api("/investigations/" + id, {
                method: "PATCH",
                body: JSON.stringify({
                  feedback: feedback || undefined,
                  resolved: form.has("resolved"),
                }),
              });
              setSaved(true);
              setRefresh((n) => n + 1);
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            Workspace feedback
            <textarea
              name="feedback"
              defaultValue={item.feedback ?? ""}
              rows={3}
              maxLength={1000}
            />
          </label>
          <label>
            <input
              type="checkbox"
              name="resolved"
              defaultChecked={!!item.resolved_at}
            />{" "}
            Mark resolved
          </label>
          <div className="row">
            <button disabled={busy}>Save review</button>
            {saved && <span role="status">Saved</span>}
          </div>
        </form>
      )}
    </article>
  );
}
