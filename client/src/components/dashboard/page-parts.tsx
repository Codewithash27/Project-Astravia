import type { ReactNode } from "react";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";

/** Title row shared by the plain dark pages. */
export function PageHead({ crumb, title, children }: { crumb: string; title: string; children?: ReactNode }) {
  return (
    <header className="res-head page-band">
      <div>
        <div className="res-crumb">
          <MobileMenuButton />
          <span className="k">{crumb}</span>
        </div>
        <h1 className="res-title">{title}</h1>
      </div>
      {children}
    </header>
  );
}

/** What a page shows when it is empty or could not load. */
export function PageNote({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="lib-state res-state">
      <h2>{title}</h2>
      <p className="lib-state-sub">{text}</p>
      {children}
    </div>
  );
}

export function LoadFailed({ what, retry }: { what: string; retry: () => void }) {
  return (
    <PageNote title={`Could not load ${what}`} text="Check your connection and try again.">
      <button type="button" className="tex-btn ghost" onClick={retry}>
        Try again
      </button>
    </PageNote>
  );
}
