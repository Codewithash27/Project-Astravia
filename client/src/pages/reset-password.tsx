import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, MailCheck, TriangleAlert } from "lucide-react";
import { Link } from "wouter";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthField } from "@/components/auth/AuthField";
import { PasswordField } from "@/components/auth/PasswordField";

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Something went wrong. Please try again.");
  return data as { message?: string; sent?: boolean };
}

function BackToSignIn() {
  return (
    <p className="auth-switch">
      <Link href="/auth" className="auth-back-link">
        <ArrowLeft aria-hidden /> Back to sign in
      </Link>
    </p>
  );
}

export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<{ message?: string; sent?: boolean }>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!identifier.trim()) return setError("Enter your username or email.");
    setError(undefined);
    setPending(true);
    try {
      const data = await postJson("/api/auth/forgot-password", { identifier: identifier.trim() });
      setSent(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthLayout
      mode="reset"
      title={<>Forgot your <i>password?</i></>}
      subtitle="Enter your username or email. We'll email you a link to set a new one."
    >
      {sent ? (
        <div className="auth-form">
          {sent.sent === false ? (
            <div className="auth-note warn" role="status">
              <TriangleAlert strokeWidth={2} aria-hidden />
              <p>{sent.message}</p>
            </div>
          ) : (
            <div className="auth-note" role="status">
              <MailCheck strokeWidth={2} aria-hidden />
              <p>{sent.message} Check your inbox and spam folder. The link expires in 30 minutes.</p>
            </div>
          )}
          <BackToSignIn />
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit} noValidate>
          <AuthField
            id="fp-identifier"
            label="Username or email"
            required
            placeholder="e.g. sara or sara@example.com"
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            error={error}
          />
          <button type="submit" className="auth-submit" disabled={pending}>
            {pending ? <Loader2 className="spin" aria-hidden /> : <ArrowRight strokeWidth={2.4} aria-hidden />}
            {pending ? "Sending..." : "Send reset link"}
          </button>
          <BackToSignIn />
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const [status, setStatus] = useState<"checking" | "valid" | "invalid" | "done">("checking");
  const [name, setName] = useState<string>();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!token) return setStatus("invalid");
    fetch(`/api/auth/reset-password/${encodeURIComponent(token)}`)
      .then((res) => res.json())
      .then((data) => {
        setName(data.firstName);
        setStatus(data.valid ? "valid" : "invalid");
      })
      .catch(() => setStatus("invalid"));
  }, [token]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 6) return setError("Use at least 6 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setError(undefined);
    setPending(true);
    try {
      await postJson("/api/auth/reset-password", { token, password });
      setStatus("done");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const title =
    status === "done" ? <>Password <i>updated</i></> : status === "invalid" ? <>Link <i>expired</i></> : <>Set a new <i>password</i></>;
  const subtitle =
    status === "done"
      ? "You can sign in with your new password now."
      : status === "invalid"
        ? "This link has expired or was already used."
        : name
          ? `Hi ${name}, choose a new password for your account.`
          : "Choose a new password for your account.";

  return (
    <AuthLayout mode="reset" title={title} subtitle={subtitle}>
      {status === "checking" ? (
        <div className="auth-form" aria-busy="true">
          <Loader2 className="spin auth-reset-wait" aria-label="Checking link" />
        </div>
      ) : status === "invalid" ? (
        <div className="auth-form">
          <div className="auth-note warn" role="alert">
            <TriangleAlert strokeWidth={2} aria-hidden />
            <p>Reset links work once and expire after 30 minutes. Ask for a new one.</p>
          </div>
          <a href="/forgot-password" className="auth-submit">
            <ArrowRight strokeWidth={2.4} aria-hidden /> Get a new link
          </a>
          <BackToSignIn />
        </div>
      ) : status === "done" ? (
        <div className="auth-form">
          <div className="auth-note" role="status">
            <CheckCircle2 strokeWidth={2} aria-hidden />
            <p>Your password was changed. Other reset links for this account no longer work.</p>
          </div>
          <a href="/auth" className="auth-submit">
            <ArrowRight strokeWidth={2.4} aria-hidden /> Sign in
          </a>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit} noValidate>
          <PasswordField
            id="rp-new"
            label="New password"
            required
            placeholder="At least 6 characters"
            autoComplete="new-password"
            shown={shown}
            onShownChange={setShown}
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordField
            id="rp-confirm"
            label="Confirm new password"
            required
            placeholder="Type it again"
            autoComplete="new-password"
            shown={shown}
            onShownChange={setShown}
            error={error}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <button type="submit" className="auth-submit" disabled={pending}>
            {pending ? <Loader2 className="spin" aria-hidden /> : <ArrowRight strokeWidth={2.4} aria-hidden />}
            {pending ? "Saving..." : "Save new password"}
          </button>
          <BackToSignIn />
        </form>
      )}
    </AuthLayout>
  );
}
