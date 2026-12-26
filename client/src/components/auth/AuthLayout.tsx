import { BRAND } from "@shared/brand";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { BrandMark, BrandWordmark } from "@/components/brand/BrandMark";
import { BrandPanel } from "./BrandPanel";

// three.js is large, so it loads on its own after the form is already usable.
const StudyRoom = lazy(() => import("./StudyRoom"));

/** Small screens show only the form, so don't download the model there. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 901px)");
    const sync = () => setWide(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return wide;
}

type AuthLayoutProps = {
  mode: "login" | "register" | "reset";
  tabs?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
};

export function AuthLayout({ mode, tabs, title, subtitle, children }: AuthLayoutProps) {
  const wide = useWide();

  return (
    <div className="auth-shell kvl">
      {wide ? <Suspense fallback={null}><StudyRoom /></Suspense> : null}
      <BrandPanel />
      <main className="auth-main">
        <div className={`auth-col ${mode}`}>
          <div className="auth-logo">
            <BrandMark />
            <BrandWordmark />
          </div>
          <header>
            <h1>
              {title ?? (mode === "login" ? (
                <>Welcome <i>back</i></>
              ) : (
                <>Create <i>account</i></>
              ))}
            </h1>
            <p>
              {subtitle ?? (mode === "login"
                ? "Students and admins both sign in here."
                : "Create a new account to access courses and exams.")}
            </p>
          </header>
          {tabs}
          {children}
        </div>
        <footer className="kvl-foot">© {new Date().getFullYear()} {BRAND} · Built by <strong>Codewithash27</strong></footer>
      </main>
    </div>
  );
}
