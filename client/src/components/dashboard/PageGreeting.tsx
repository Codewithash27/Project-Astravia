import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";

type PageGreetingProps = {
  greeting: string;
  firstName: string;
  photo?: string | null;
  initials: string;
  profileHref: string;
};

// The account menu lives once, at the bottom of the sidebar (on every page). photo/initials/profileHref
// are still accepted so the dashboards don't need to change.
export function PageGreeting({ greeting, firstName }: PageGreetingProps) {
  return (
    <header className="dsh-greet page-band">
      <div>
        <div className="dsh-greet-menu empty:hidden"><MobileMenuButton /></div>
        <h1>
          {greeting},{" "}
          <i>{firstName}</i>
        </h1>
      </div>
    </header>
  );
}
