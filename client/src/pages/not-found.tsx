import { Link, useLocation } from "wouter";
import { ArrowLeft, Home, LogIn } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

export default function NotFound() {
  const [location] = useLocation();
  const { user } = useAuth();

  const isStudent = user?.role === "student";
  const home = !user ? "/auth" : isStudent ? "/student/dashboard" : "/admin/dashboard";
  const homeLabel = !user ? "Sign in" : "Back to dashboard";
  const links = !user
    ? []
    : isStudent
      ? [
          { href: "/student/my-courses", label: "My courses" },
          { href: "/student/upcoming-exams", label: "Upcoming exams" },
          { href: "/student/ai-assistant", label: "AI assistant" },
        ]
      : [
          { href: "/admin/courses", label: "Courses" },
          { href: "/admin/students", label: "Students" },
          { href: "/admin/reports", label: "Reports" },
        ];

  const goBack = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign(home);
  };

  return (
    <main className="dsh nf">
      <div className="nf-grid" aria-hidden />
      <div className="nf-glow" aria-hidden />

      <div className="nf-card">
        <p className="nf-code">404</p>
        <h1 className="nf-title">Page not found</h1>
        <p className="nf-sub">The link may be old, or the page was moved.</p>

        <code className="nf-path" title={location}>{location}</code>

        <div className="nf-actions">
          <Link href={home} className="dsh-btn lime tall">
            {user ? <Home size={16} strokeWidth={2.2} /> : <LogIn size={16} strokeWidth={2.2} />}
            {homeLabel}
          </Link>
          <button type="button" className="dsh-btn ghost tall nf-ghost" onClick={goBack}>
            <ArrowLeft size={16} strokeWidth={2.2} /> Go back
          </button>
        </div>

        {links.length ? (
          <nav className="nf-links" aria-label="Popular pages">
            <span>Or try</span>
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="nf-link">
                {l.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>
    </main>
  );
}
