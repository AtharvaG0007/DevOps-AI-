import { Link } from "react-router-dom";
import {
  ArrowRight,
  GitCommitHorizontal,
  ListChecks,
  Terminal,
} from "lucide-react";
export function Home() {
  return (
    <main className="landing">
      <header className="row between">
        <Link to="/" className="wordmark">
          DevOps AI
        </Link>
        <Link to="/login">
          Sign in <ArrowRight />
        </Link>
      </header>
      <section className="hero">
        <div className="pitch">
          <h1>Trace a failed build to its cause</h1>
          <p>
            Review GitHub changes, Vercel builds and Supabase logs together. See
            what the evidence confirms and what to check next.
          </p>
          <Link to="/login?mode=signup" className="button button-primary">
            Create account <ArrowRight />
          </Link>
          <small>Read-only diagnostics · Bring your own AI key</small>
        </div>
        <article className="panel example">
          <header className="row between">
            <span>Example investigation</span>
            <code>build</code>
          </header>
          <div className="trace">
            <div>
              <GitCommitHorizontal />
              <small>GitHub · Change</small>
              <p>The app now reads a database URL at build time</p>
            </div>
            <div>
              <Terminal />
              <small>Vercel · Build error</small>
              <pre>
                Missing environment variable{"\n"}
                <strong>DATABASE_URL</strong>
              </pre>
            </div>
            <div>
              <ListChecks />
              <small>Finding · Likely cause</small>
              <p>
                The build may lack the new variable. Check its scope in Vercel
                before redeploying.
              </p>
            </div>
          </div>
          <footer>No production changes are made</footer>
        </article>
      </section>
    </main>
  );
}
