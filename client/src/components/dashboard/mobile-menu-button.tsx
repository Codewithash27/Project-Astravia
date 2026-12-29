import { Menu } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSidebar } from "@/hooks/use-sidebar";
import { useUnread } from "@/hooks/use-unread";
import { cn } from "@/lib/utils";

/** Opens the sidebar drawer on mobile. Dark pages drop the app bar, so each page header renders this. */
export function MobileMenuButton() {
  const isMobile = useIsMobile();
  const { setMobileOpen } = useSidebar();
  const unread = useUnread() > 0;
  if (!isMobile) return null;
  return (
    <button type="button" className={cn("rail-icon-btn", unread && "menu-dot")} aria-label={unread ? "Open menu, new notifications" : "Open menu"} onClick={() => setMobileOpen(true)}>
      <Menu strokeWidth={2} />
    </button>
  );
}
