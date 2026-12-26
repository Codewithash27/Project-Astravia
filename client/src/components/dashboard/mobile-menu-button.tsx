import { Menu } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSidebar } from "@/hooks/use-sidebar";

/** Opens the sidebar drawer on mobile. Dark pages drop the app bar, so each page header renders this. */
export function MobileMenuButton() {
  const isMobile = useIsMobile();
  const { setMobileOpen } = useSidebar();
  if (!isMobile) return null;
  return (
    <button type="button" className="rail-icon-btn" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
      <Menu strokeWidth={2} />
    </button>
  );
}
