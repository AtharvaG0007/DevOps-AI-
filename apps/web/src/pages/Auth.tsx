import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  configIssue,
  createSupabaseBrowserClient,
} from "../lib/supabase/client";
import { selectWorkspace } from "../services/api";

export function AuthBoundary() {
  if (!configIssue) return <Outlet />;
  return (
    <main className="center">
      <section className="panel stack">
        <h1>Sign-in unavailable</h1>
        <p role="alert">{configIssue}</p>
        <Link to="/">Back to DevOps AI</Link>
      </section>
    </main>
  );
}

export function Protected() {
  const [user, setUser] = useState<string | null>();
  useEffect(() => {
    const {
      data: { subscription },
    } = createSupabaseBrowserClient().auth.onAuthStateChange((_, session) => {
      const previous = sessionStorage.getItem("devops.account");
      if (!session || (previous && previous !== session.user.id))
        selectWorkspace();
      if (session) sessionStorage.setItem("devops.account", session.user.id);
      else sessionStorage.removeItem("devops.account");
      setUser(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);
  if (user === undefined) return <p role="status">Loading session…</p>;
  return user ? <Outlet key={user} /> : <Navigate to="/login" replace />;
}

const titles = {
  login: "Sign in",
  signup: "Create account",
  recover: "Reset password",
  update: "Set new password",
  magic: "Email a sign-in link",
};
type Mode = keyof typeof titles;

export function Login({ reset = false }: { reset?: boolean }) {
  const [q] = useSearchParams();
  const [mode, setMode] = useState<Mode>(
    reset ? "update" : q.get("mode") === "signup" ? "signup" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const auth = createSupabaseBrowserClient().auth;
  useEffect(() => {
    let active = true;
    auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || (reset && !data.session))
          setError("This link is invalid or expired. Request a new link.");
        else if (data.session && !reset)
          navigate("/dashboard", { replace: true });
      })
      .catch(() => {
        if (active) setError("Could not check sign-in. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [auth, navigate, reset]);

  function change(next: Mode) {
    setPassword("");
    setError("");
    setNotice("");
    setMode(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const address = email.trim().toLowerCase();
    const redirect = location.origin + "/auth/confirm";
    try {
      if (mode === "recover") {
        const result = await auth.resetPasswordForEmail(address, {
          redirectTo: location.origin + "/auth/reset",
        });
        if (result.error) throw result.error;
      } else if (mode === "magic") {
        const result = await auth.signInWithOtp({
          email: address,
          options: { emailRedirectTo: redirect, shouldCreateUser: false },
        });
        if (result.error) throw result.error;
      } else if (mode === "update") {
        const result = await auth.updateUser({ password });
        if (result.error) throw result.error;
        navigate("/dashboard", { replace: true });
        return;
      } else {
        const credentials = { email: address, password };
        const result =
          mode === "signup"
            ? await auth.signUp({
                ...credentials,
                options: { emailRedirectTo: redirect },
              })
            : await auth.signInWithPassword(credentials);
        if (result.error) throw result.error;
        if (result.data.session) {
          navigate("/dashboard", { replace: true });
          return;
        }
      }
      setPassword("");
      setNotice(
        "Check your email and open the link in this browser to continue.",
      );
    } catch (e) {
      setError(
        e instanceof Error && "code" in e && e.code === "invalid_credentials"
          ? "Email or password did not match. Try again or reset your password."
          : e instanceof Error
            ? e.message
            : "Unable to complete sign-in.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <section className="panel stack">
        <Link className="wordmark" to="/">
          DevOps AI
        </Link>
        <h1>{titles[mode]}</h1>
        <form onSubmit={submit} className="stack">
          {mode !== "update" && (
            <label className="field">
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          )}
          {mode !== "recover" && mode !== "magic" && (
            <label className="field">
              {mode === "update" ? "New password" : "Password"}
              <input
                type="password"
                required
                minLength={mode === "login" ? 1 : 8}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <button className="button-primary" disabled={busy}>
            {busy ? "Please wait…" : titles[mode]}
          </button>
        </form>
        {mode === "login" && (
          <>
            <button disabled={busy} onClick={() => change("magic")}>
              Send me a magic link
            </button>
            <div className="row between">
              <button
                className="text"
                disabled={busy}
                onClick={() => change("recover")}
              >
                Forgot password?
              </button>
              <button
                className="text"
                disabled={busy}
                onClick={() => change("signup")}
              >
                Create account
              </button>
            </div>
          </>
        )}
        {mode === "update" ? (
          <Link to="/login">Return to sign-in</Link>
        ) : (
          mode !== "login" && (
            <button disabled={busy} onClick={() => change("login")}>
              Return to sign-in
            </button>
          )
        )}
        <small>Use the same browser to open email links</small>
      </section>
    </main>
  );
}

export function AuthCallback() {
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    createSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data.session) setFailed(true);
        else navigate("/dashboard", { replace: true });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [navigate]);
  return (
    <main className="center">
      {failed ? (
        <section className="panel stack">
          <h1>Link unavailable</h1>
          <p role="alert">
            The link may have expired or been opened in a different browser.
          </p>
          <Link to="/login">Sign in again</Link>
        </section>
      ) : (
        <p role="status">Checking sign-in link…</p>
      )}
    </main>
  );
}
