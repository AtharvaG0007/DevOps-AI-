import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useNavigate,
  useOutletContext,
} from "react-router-dom";
import {
  FolderGit2,
  LayoutDashboard,
  LogOut,
  Search,
  Settings2,
  Users,
} from "lucide-react";
import { createSupabaseBrowserClient } from "../lib/supabase/client";
import { api, selectWorkspace, selectedWorkspace } from "../services/api";

type Role = "owner" | "admin" | "member";
type Workspace = { id: string; name: string; role: Role };
type Directory = {
  user: { id: string; email: string };
  profile: { display_name: string | null } | null;
  workspaces: Workspace[];
};
type Member = { user_id: string; display_name: string | null; role: Role };
type Context = Directory & { workspace: Workspace; refresh: () => void };
export const useWorkspace = () => useOutletContext<Context>();

export function WorkspaceShell() {
  const [directory, setDirectory] = useState<Directory>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setError("");
    api<Directory>("/workspaces")
      .then((result) => {
        if (!active) return;
        if (!result.workspaces.some((w) => w.id === selectedWorkspace()))
          selectWorkspace(result.workspaces[0]?.id);
        setDirectory(result);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  function choose(id: string) {
    selectWorkspace(id);
    // Clear all cached page state before loading the next workspace.
    setDirectory(undefined);
    refresh((n) => n + 1);
    navigate("/dashboard", { replace: true });
  }

  async function signOut() {
    try {
      const { error } = await createSupabaseBrowserClient().auth.signOut({
        scope: "local",
      });
      if (error) throw error;
      selectWorkspace();
      navigate("/", { replace: true });
    } catch {
      setError("Sign-out failed. Please try again.");
    }
  }

  const workspace = directory?.workspaces.find(
    (w) => w.id === selectedWorkspace(),
  );
  return (
    <div className="shell">
      <aside>
        <Link to="/dashboard" className="wordmark">
          DevOps AI
        </Link>
        {workspace && (
          <label className="field">
            Workspace
            <select
              value={workspace.id}
              onChange={(e) => choose(e.target.value)}
            >
              {directory?.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <nav aria-label="Workspace">
          <NavLink to="/dashboard">
            <LayoutDashboard />
            Overview
          </NavLink>
          <NavLink to="/projects">
            <FolderGit2 />
            Projects
          </NavLink>
          <NavLink to="/investigations/new">
            <Search />
            Investigate
          </NavLink>
          <NavLink to="/settings">
            <Settings2 />
            Integrations
          </NavLink>
          <NavLink to="/workspace">
            <Users />
            Workspace & profile
          </NavLink>
        </nav>
        <div className="account stack">
          <small>{directory?.user.email}</small>
          <button onClick={signOut}>
            <LogOut />
            Sign out
          </button>
        </div>
      </aside>
      <main className="content">
        {error && (
          <div className="row">
            <p role="alert" className="error">
              {error}
            </p>
            <button onClick={() => refresh((n) => n + 1)}>Retry</button>
          </div>
        )}
        {directory ? (
          <>
            {workspace ? (
              <Outlet
                key={workspace.id}
                context={
                  {
                    ...directory,
                    workspace,
                    refresh: () => refresh((n) => n + 1),
                  } satisfies Context
                }
              />
            ) : (
              <section className="stack">
                <h1>Create your first workspace</h1>
                <CreateWorkspace onCreated={choose} />
              </section>
            )}
          </>
        ) : (
          !error && <p role="status">Loading workspaces…</p>
        )}
      </main>
    </div>
  );
}

function CreateWorkspace({ onCreated }: { onCreated: (id: string) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    setBusy(true);
    try {
      const { workspace } = await api<{ workspace: Workspace }>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      onCreated(workspace.id);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel stack" onSubmit={create}>
      <label className="field">
        New workspace name
        <input name="name" required maxLength={80} />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={busy}>Create workspace</button>
    </form>
  );
}

export function WorkspaceSettings() {
  const { user, profile, workspace, refresh } = useWorkspace();
  const [members, setMembers] = useState<Member[]>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const owner = workspace.role === "owner";
  const admin = owner || workspace.role === "admin";
  const loadMembers = () =>
    api<{ members: Member[] }>("/workspaces/members")
      .then((result) => setMembers(result.members))
      .catch((e) => setError(e.message));
  useEffect(() => {
    void loadMembers();
  }, []);

  async function save(path: string, method: string, data?: object) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/workspaces" + path, { method, body: JSON.stringify(data) });
      if (path.startsWith("/members")) await loadMembers();
      refresh();
      setNotice("Changes saved");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(path: string, method = "PATCH") {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void save(
        path,
        method,
        Object.fromEntries(new FormData(event.currentTarget)),
      );
    };
  }

  return (
    <div className="stack">
      <h1>Workspace & profile</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="split">
        <form className="panel stack" onSubmit={submit("/profile")}>
          <h2>Profile</h2>
          <label className="field">
            Display name
            <input
              name="display_name"
              required
              maxLength={80}
              defaultValue={profile?.display_name || ""}
            />
          </label>
          <small>
            Your member ID <code>{user.id}</code>
          </small>
          <button disabled={busy}>Save profile</button>
        </form>
        <CreateWorkspace
          onCreated={(id) => {
            selectWorkspace(id);
            location.assign("/dashboard");
          }}
        />
      </div>
      {admin && (
        <form className="row panel" onSubmit={submit("")}>
          <label className="field">
            Workspace name
            <input
              name="name"
              required
              maxLength={80}
              defaultValue={workspace.name}
            />
          </label>
          <button disabled={busy}>Rename workspace</button>
        </form>
      )}
      <section className="panel stack">
        <h2>Members</h2>
        {admin && (
          <form className="row" onSubmit={submit("/members", "POST")}>
            <label className="field">
              Existing user ID
              <input name="user_id" required autoComplete="off" />
            </label>
            <label className="field">
              Role
              <select name="role">
                <option value="member">Member</option>
                {owner && <option value="admin">Admin</option>}
              </select>
            </label>
            <button disabled={busy}>Add member</button>
          </form>
        )}
        {!members && !error && <p role="status">Loading members…</p>}
        {members?.map((m) => (
          <div key={m.user_id} className="line row between">
            <span>
              {m.display_name || m.user_id} {m.user_id === user.id && "(you)"}
            </span>
            <small>{m.role}</small>
            {admin &&
              m.user_id !== user.id &&
              m.role !== "owner" &&
              (owner || m.role === "member") && (
                <div className="row">
                  {owner && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        save("/members", "POST", {
                          user_id: m.user_id,
                          role: m.role === "member" ? "admin" : "member",
                        })
                      }
                    >
                      Make {m.role === "member" ? "admin" : "member"}
                    </button>
                  )}
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Remove this member from this workspace?"))
                        void save("/members/" + m.user_id, "DELETE");
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
          </div>
        ))}
      </section>
    </div>
  );
}
