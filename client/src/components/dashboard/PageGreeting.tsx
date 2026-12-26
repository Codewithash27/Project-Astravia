import { BRAND } from "@shared/brand";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";

type PageGreetingProps = {
  workspace: "Admin" | "Student";
  greeting: string;
  firstName: string;
  photo?: string | null;
  initials: string;
  profileHref: string;
};

// The account menu lives once, at the bottom of the sidebar (on every page). photo/initials/profileHref
// are still accepted so the dashboards don't need to change.
export function PageGreeting({ workspace, greeting, firstName }: PageGreetingProps) {
  return (
    <header className="dsh-greet">
      <div>
        <div className="dsh-greet-menu empty:hidden"><MobileMenuButton /></div>
        <p className="k">{BRAND} · {workspace} workspace</p>
        <h1>
          {greeting},{" "}
          <i>{firstName}</i>
        </h1>
      </div>
    </header>
  );
}
