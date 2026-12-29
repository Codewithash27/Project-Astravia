import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useShop } from "@/hooks/use-shop";
import { Link, useLocation } from "wouter";
import { BrandWordmark, BrandGlyph } from "@/components/brand/BrandMark";
import {
  BarChart3,
  Bell,
  LogOut,
  Bot,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  Moon,
  ShoppingBag,
  Sun,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useColorTheme } from "@/lib/color-theme";
import { useUnread } from "@/hooks/use-unread";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { plans } from "@shared/plans";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type NavChild = { id: string; label: string; href: string };
type NavItemData = {
  id: string;
  label: string;
  href?: string;
  icon: ReactNode;
  children?: NavChild[];
};

type SidebarProps = {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
};

function pathMatches(location: string, href: string) {
  if (href === "/admin/dashboard" || href === "/student/dashboard") {
    return location === href || location === "/";
  }
  if (href === "/student/my-courses" && location.startsWith("/student/quiz/")) return true;
  if (href === "/student/upcoming-exams" && location.startsWith("/student/take-exam/")) return true;
  return location === href || location.startsWith(href + "/");
}

type Pill = { top: number; left: number; width: number; height: number; borderRadius: string };

// Every page mounts its own sidebar, so remember where the highlight was to slide it from there.
let lastPill: Pill | null = null;

/** The one highlight behind the current page's link. It follows whichever nav row has the "on" class. */
function useNavPill(deps: unknown[]) {
  const nav = useRef<HTMLElement>(null);
  const [pill, setPill] = useState(lastPill);

  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const place = () => {
      const row = el.querySelector<HTMLElement>(".on");
      if (!row) return setPill(null);
      const box = row.getBoundingClientRect();
      const base = el.getBoundingClientRect();
      lastPill = {
        top: box.top - base.top + el.scrollTop,
        left: box.left - base.left,
        width: box.width,
        height: box.height,
        borderRadius: getComputedStyle(row).borderRadius,
      };
      setPill(lastPill);
    };
    if (!lastPill) place();
    const frame = requestAnimationFrame(place);
    // Menus above the row can still be opening or closing.
    const observer = new ResizeObserver(place);
    el.querySelectorAll(".subnav").forEach((menu) => observer.observe(menu));
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, deps);

  return { nav, pill };
}

function openSections(items: NavItemData[], location: string) {
  const open: Record<string, boolean> = {};
  items.forEach((item) => {
    if (
      (item.href && pathMatches(location, item.href)) ||
      item.children?.some((c) => pathMatches(location, c.href))
    ) {
      open[item.id] = true;
    }
  });
  return open;
}

function CountBadge({ count, text }: { count: number; text: string }) {
  if (!count) return null;
  return (
    <span className="rail-count">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {text}</span>
    </span>
  );
}

function RailIcon({ children }: { children: ReactNode }) {
  return <span className="rail-icon">{children}</span>;
}

/** Says what a click switches to, like the other rows say where they lead. */
function ThemeRow({ collapsed }: { collapsed: boolean }) {
  const { theme, toggle } = useColorTheme();
  const label = theme === "dark" ? "Light theme" : "Dark theme";
  const button = (
    <button type="button" className="ni" onClick={toggle} aria-label={collapsed ? label : undefined}>
      <RailIcon>{theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}</RailIcon>
      {!collapsed && <span className="ni-label">{label}</span>}
    </button>
  );
  if (!collapsed) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function NavItem({
  href,
  label,
  icon,
  active,
  count = 0,
  countText = "",
  collapsed,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  count?: number;
  countText?: string;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const link = (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn("ni", active && "on")}
      aria-current={active ? "page" : undefined}
    >
      {icon}
      {!collapsed && <span className="ni-label">{label}</span>}
      <CountBadge count={count} text={countText} />
    </Link>
  );

  if (!collapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div>{link}</div>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function NavGroup({
  label,
  icon,
  open,
  active = false,
  count = 0,
  collapsed,
  onToggle,
  children,
}: {
  label: string;
  icon: ReactNode;
  open: boolean;
  active?: boolean;
  count?: number;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const button = (
    <button
      type="button"
      className={cn("ni", active && "on")}
      aria-expanded={open}
      onClick={onToggle}
    >
      {icon}
      {!collapsed && (
        <>
          <span className="ni-label">{label}</span>
          {open ? (
            <ChevronDown className="rail-chevron" strokeWidth={2.4} aria-hidden />
          ) : (
            <ChevronRight className="rail-chevron" strokeWidth={2.4} aria-hidden />
          )}
        </>
      )}
      {(collapsed || !open) && <CountBadge count={count} text="to grade" />}
    </button>
  );

  return (
    <div>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <div>{button}</div>
          </TooltipTrigger>
          <TooltipContent side="right">{label}</TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
      {!collapsed && (
        <div className={cn("subnav", open && "open")}>
          <div>
            <div className="subnav-list">{children}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Sidebar({
  mobileOpen = false,
  onMobileClose,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const [location] = useLocation();
  const { user, logoutMutation } = useAuth();
  const isMobile = useIsMobile();
  const isAdmin = user?.role === "admin" || user?.role === "superadmin";

  // The shop only shows once something is on sale.
  const shop = useShop().data;
  const hasShop = !!shop && (shop.courses.length > 0 || shop.plans.some((p) => p.offer));

  const menuItems: NavItemData[] = useMemo(() => {
    if (isAdmin) {
      return [
        {
          id: "dashboard",
          label: "Dashboard",
          href: "/admin/dashboard",
          icon: (
            <RailIcon>
              <LayoutDashboard strokeWidth={2} />
            </RailIcon>
          ),
        },
        {
          id: "academics",
          label: "Academics",
          icon: (
            <RailIcon>
              <GraduationCap strokeWidth={2} />
            </RailIcon>
          ),
          children: [
            { id: "courses", label: "Courses", href: "/admin/courses" },
            { id: "exams", label: "Exams", href: "/admin/exams" },
            { id: "grading", label: "Grading", href: "/admin/grading" },
            { id: "materials", label: "Course materials", href: "/admin/course-materials" },
            { id: "certificates", label: "Certificates", href: "/admin/certificates" },
          ],
        },
        {
          id: "students",
          label: "Students",
          icon: (
            <RailIcon>
              <Users strokeWidth={2} />
            </RailIcon>
          ),
          children: [
            { id: "students-list", label: "All Students", href: "/admin/students" },
            { id: "batches", label: "Batches", href: "/admin/batches" },
          ],
        },
        {
          id: "announcements",
          label: "Announcements",
          href: "/admin/announcements",
          icon: (
            <RailIcon>
              <Megaphone strokeWidth={2} />
            </RailIcon>
          ),
        },
        {
          id: "discussions",
          label: "Discussions",
          href: "/discussions",
          icon: (
            <RailIcon>
              <MessagesSquare strokeWidth={2} />
            </RailIcon>
          ),
        },
        {
          id: "packages",
          label: "Packages & Sales",
          href: "/admin/packages",
          icon: (
            <RailIcon>
              <ShoppingBag strokeWidth={2} />
            </RailIcon>
          ),
        },
        {
          id: "reports",
          label: "Reports",
          href: "/admin/reports",
          icon: (
            <RailIcon>
              <BarChart3 strokeWidth={2} />
            </RailIcon>
          ),
        },
        // Theme Studio hidden from the nav (route /admin/theme-studio still exists).
        {
          id: "profile",
          label: "Profile",
          href: "/admin/profile",
          icon: (
            <RailIcon>
              <UserRound strokeWidth={2} />
            </RailIcon>
          ),
        },
      ];
    }

    return [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/student/dashboard",
        icon: (
          <RailIcon>
            <LayoutDashboard strokeWidth={2} />
          </RailIcon>
        ),
      },
      {
        id: "learning",
        label: "Learning",
        icon: (
          <RailIcon>
            <GraduationCap strokeWidth={2} />
          </RailIcon>
        ),
        children: [
          { id: "my-courses", label: "My Courses", href: "/student/my-courses" },
          { id: "study-plan", label: "Study plan", href: "/student/study-plan" },
          { id: "practice", label: "Practice test", href: "/student/practice" },
          { id: "upcoming", label: "Upcoming Exams", href: "/student/upcoming-exams" },
          { id: "results", label: "Results & Progress", href: "/student/results" },
          { id: "certificates", label: "Certificates", href: "/student/certificates" },
        ],
      },
      {
        id: "discussions",
        label: "Discussions",
        href: "/discussions",
        icon: (
          <RailIcon>
            <MessagesSquare strokeWidth={2} />
          </RailIcon>
        ),
      },
      {
        id: "notifications",
        label: "Notifications",
        href: "/student/notifications",
        icon: (
          <RailIcon>
            <Bell strokeWidth={2} />
          </RailIcon>
        ),
      },
      ...(hasShop
        ? [
            {
              id: "shop",
              label: "Shop",
              href: "/student/shop",
              icon: (
                <RailIcon>
                  <ShoppingBag strokeWidth={2} />
                </RailIcon>
              ),
            },
          ]
        : []),
      {
        id: "ai",
        label: "AI Assistant",
        href: "/student/ai-assistant",
        icon: (
          <RailIcon>
            <Bot strokeWidth={2} />
          </RailIcon>
        ),
      },
      {
        id: "profile",
        label: "My Profile",
        href: "/student/profile",
        icon: (
          <RailIcon>
            <UserRound strokeWidth={2} />
          </RailIcon>
        ),
      },
    ];
  }, [isAdmin, hasShop]);

  const [expandedSections, setExpandedSections] = useState(() => openSections(menuItems, location));
  useEffect(() => {
    setExpandedSections(openSections(menuItems, location));
  }, [menuItems, location]);

  // Shares its first key with the grading page, so saving a grade refreshes it.
  const { data: toGrade } = useQuery<{ count: number }>({
    queryKey: ["/api/admin/exam-attempts", "to-grade"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/exam-attempts/to-grade")).json(),
    enabled: isAdmin,
  });
  const { data: waiting } = useQuery<{ count: number }>({
    queryKey: ["/api/forum/waiting"],
    enabled: isAdmin,
    refetchInterval: 60_000,
  });
  const unread = useUnread();
  const counts: Record<string, number> = {
    grading: toGrade?.count ?? 0,
    discussions: waiting?.count ?? 0,
    notifications: unread,
  };

  const { nav, pill } = useNavPill([location, collapsed, isMobile, expandedSections, !!user]);

  if (!user) return null;

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => {
      const wasOpen = prev[id];
      const next: Record<string, boolean> = {};
      Object.keys(prev).forEach((key) => {
        next[key] = false;
      });
      if (!wasOpen) next[id] = true;
      return next;
    });
  };

  const handleNavigate = () => {
    if (isMobile) onMobileClose?.();
  };

  const initials =
    `${user.firstName?.charAt(0) || ""}${user.lastName?.charAt(0) || ""}`.toUpperCase() || "U";
  const profileHref = isAdmin ? "/admin/profile" : "/student/profile";
  const mainItems = menuItems;
  const footItems: NavItemData[] = [];
  const roleLabel = user.role === "superadmin" ? "Super admin" : user.role === "admin" ? "Admin" : "Student";
  const plan = plans.find((p) => p.id === shop?.current);
  const planHref = hasShop ? "/student/shop?tab=features" : "/student/profile";
  const photo = getProfilePhotoSrc(user.profilePhoto);
  const displayName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.username;

  const renderItems = (items: NavItemData[]) =>
    items.map((item) => {
      const visibleChildren = item.children ?? [];
      const hasChildren = visibleChildren.length > 0;
      const childActive = visibleChildren.some((c) => pathMatches(location, c.href));
      const selfActive = item.href ? pathMatches(location, item.href) : false;
      const isExpanded = !!expandedSections[item.id];

      if (hasChildren) {
        return (
          <NavGroup
            key={item.id}
            label={item.label}
            icon={item.icon}
            open={isExpanded}
            active={childActive && (collapsed || !isExpanded)}
            count={visibleChildren.reduce((sum, child) => sum + (counts[child.id] ?? 0), 0)}
            collapsed={collapsed}
            onToggle={() => {
              if (collapsed) onToggleCollapse?.();
              toggleSection(item.id);
            }}
          >
            {visibleChildren.map((child) => {
              const active = pathMatches(location, child.href);
              return (
                <Link
                  key={child.id}
                  href={child.href}
                  onClick={handleNavigate}
                  className={cn("si", active && "on")}
                  aria-current={active ? "page" : undefined}
                >
                  {child.label}
                  <CountBadge count={counts[child.id] ?? 0} text="to grade" />
                </Link>
              );
            })}
          </NavGroup>
        );
      }

      if (!item.href) return null;

      return (
        <NavItem
          key={item.id}
          href={item.href}
          label={item.label}
          icon={item.icon}
          active={collapsed ? selfActive || childActive : selfActive}
          count={counts[item.id] ?? 0}
          countText={item.id === "discussions" ? "waiting for a teacher" : "new"}
          collapsed={collapsed}
          onNavigate={handleNavigate}
        />
      );
    });

  const rail = (
    <div className={cn("rail", collapsed && !isMobile && "is-collapsed")}>
      <div className="rail-brand">
        <div
          className="rail-logo kv-anim"
          aria-label={collapsed ? "Expand sidebar" : undefined}
          role={collapsed && !isMobile ? "button" : undefined}
          tabIndex={collapsed && !isMobile ? 0 : undefined}
          onClick={collapsed && !isMobile ? onToggleCollapse : undefined}
          onKeyDown={
            collapsed && !isMobile
              ? (event) => {
                  if (event.key === "Enter" || event.key === " ") onToggleCollapse?.();
                }
              : undefined
          }
        >
          <BrandGlyph />
        </div>
        {!collapsed && (
          <div className="rail-brand-text">
            <BrandWordmark className="rail-name" />
            <div className="rail-sub">by Codewithash27</div>
          </div>
        )}
        {isMobile ? (
          <button type="button" className="rail-icon-btn" onClick={onMobileClose} aria-label="Close menu">
            <X strokeWidth={2} />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              className="rail-icon-btn rail-collapse"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
            >
              <ChevronRight className="rail-chevron turn" strokeWidth={2.4} />
            </button>
          )
        )}
      </div>

      <TooltipProvider delayDuration={0}>
        <nav ref={nav} className="rail-nav" aria-label="Workspace">
          {pill ? <span className="rail-pill" style={pill} aria-hidden /> : null}
          {renderItems(mainItems)}
          <div className="rail-spacer" />
          <ThemeRow collapsed={collapsed} />
          {footItems.length > 0 && (
            <>
              {!collapsed && <div className="k">Studio</div>}
              {renderItems(footItems)}
            </>
          )}
        </nav>
      </TooltipProvider>

      <DropdownMenu>
        {/* The plan badge is its own link, so it sits beside the menu button instead of inside it. */}
        <div className="rail-account">
          <DropdownMenuTrigger asChild>
            <button type="button" className="rail-account-btn" aria-label={`Account menu for ${displayName}`}>
              {photo ? (
                <img src={photo} alt="" className="rail-avatar" />
              ) : (
                <span className="rail-avatar">{initials}</span>
              )}
              {!collapsed && (
                <>
                  <span className="rail-user-text">
                    <span className="rail-user-name">{displayName}</span>
                    {plan ? null : <span className={cn("rail-role", isAdmin && "admin")}>{roleLabel}</span>}
                  </span>
                  <ChevronsUpDown className="rail-account-chev" strokeWidth={2} aria-hidden />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          {plan && !collapsed ? (
            <Link href={planHref} onClick={handleNavigate} className={cn("rail-plan", plan.id)} title="See your plan">
              <PlanEmblem plan={plan.id} />
              {plan.label}
              <span className="sr-only"> plan, see what it includes</span>
            </Link>
          ) : null}
        </div>
        <DropdownMenuContent
          side={collapsed ? "right" : "top"}
          align={collapsed ? "end" : "start"}
          sideOffset={10}
          collisionPadding={16}
          className="dsh-menu rail-menu"
        >
          <div className="dsh-menu-who">
            {photo ? (
              <img src={photo} alt="" className="rail-avatar" />
            ) : (
              <span className="rail-avatar">{initials}</span>
            )}
            <div>
              <strong>{displayName}</strong>
              <p>{user.email || user.username}</p>
            </div>
          </div>
          {plan && collapsed ? (
            <DropdownMenuItem asChild className="dsh-menu-item">
              <Link href={planHref}>
                <PlanEmblem plan={plan.id} size={18} />
                {plan.label} plan
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild className="dsh-menu-item">
            <Link href={`${profileHref}?tab=security`} onClick={handleNavigate}>
              <KeyRound strokeWidth={2} aria-hidden />
              Change password
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            className="dsh-menu-item out"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            <LogOut strokeWidth={2} aria-hidden />
            {logoutMutation.isPending ? "Signing out..." : "Log out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  if (isMobile) {
    return (
      <>
        {mobileOpen && (
          <div className="rail-backdrop" onClick={onMobileClose} aria-hidden />
        )}
        <aside
          className={cn("rail-drawer", mobileOpen && "open")}
          aria-label="Main navigation"
          aria-hidden={!mobileOpen}
        >
          {rail}
        </aside>
      </>
    );
  }

  return (
    <aside className="rail-slot" aria-label="Main navigation">
      {rail}
    </aside>
  );
}

export { NavItem, NavGroup };
