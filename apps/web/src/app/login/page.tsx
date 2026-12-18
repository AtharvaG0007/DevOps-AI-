"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, ArrowLeft, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<"signup" | "login">(searchParams.get("mode") === "login" ? "login" : "signup");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    searchParams.get("error") === "verification_failed"
      ? "The previous sign-in link is invalid or expired. Sign in with your password instead."
      : null
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const result =
        mode === "signup"
          ? await supabase.auth.signUp({ email: email.trim().toLowerCase(), password, options: { data: { full_name: fullName.trim() } } })
          : await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });

      if (result.error) throw result.error;

      // With Supabase email confirmation disabled, signup returns an active session.
      // If confirmation is still enabled in the Supabase project, no session is
      // returned and we explain the required dashboard setting rather than claiming success.
      if (mode === "signup" && !result.data.session) {
        setError("Supabase is still requiring email confirmation. In Supabase Dashboard, open Authentication → Providers → Email and turn off Confirm email, then try again.");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-brand"><Link href="/"><span className="brand-mark"><Activity size={18}/></span> devops<span className="brand-muted">.ai</span></Link></div>
      <section className="auth-card">
        <div className="auth-kicker">WORKSPACE ACCESS</div>
        <h1>{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
        <p>{mode === "signup" ? "Create an account and open your DevOps AI workspace." : "Sign in directly to your DevOps AI workspace."}</p>
        {error && <p role="alert" style={{padding:11,border:"1px solid #59313a",background:"#21151a",borderRadius:7,color:"#ffabb7",fontSize:11,lineHeight:1.6}}>{error}</p>}
        <form onSubmit={handleSubmit} className="auth-form">
          {mode === "signup" && <><label htmlFor="fullName">Full name</label><input id="fullName" name="fullName" type="text" autoComplete="name" placeholder="Your full name" required value={fullName} onChange={e => setFullName(e.target.value)} /></>}
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required value={email} onChange={e => setEmail(e.target.value)} />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="Enter your password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} />
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}</button>
        </form>
        <div className="auth-separator"><span>NO EMAIL VERIFICATION REQUIRED</span></div>
        <p style={{fontSize:11,textAlign:"center",color:"#9aa6b4"}}>
          {mode === "signup" ? "Already have an account?" : "New to DevOps AI?"}{" "}
          <button type="button" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(null); }} style={{background:"none",border:0,padding:0,color:"#c7f36b",cursor:"pointer",font:"inherit",fontWeight:700}}>
            {mode === "signup" ? "Sign in" : "Create account"}
          </button>
        </p>
        <div className="auth-security"><ShieldCheck size={16}/> Your repositories and diagnostic data stay private to your workspace.</div>
        <Link className="back-link" href="/"><ArrowLeft size={14}/> Back to overview</Link>
      </section>
      <div className="auth-foot">Evidence-led debugging. Human-approved changes.</div>
    </main>
  );
}
