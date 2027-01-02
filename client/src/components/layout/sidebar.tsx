import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useShop } from "@/hooks/use-shop";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { Link, useLocation } from "wouter";
import { BrandWordmark, BrandGlyph } from "@/components/brand/BrandMark";
import { ChevronRight, ChevronsUpDown, KeyRound, LogOut, UserRound, X } from "lucide-react";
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
import { ASSISTANT } from "@shared/brand";
import { NavIcon } from "@/components/layout/nav-icons";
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
  const [pill, setPill] = useState<CSSProperties | null>(lastPill);
  const row = useRef<{ el: HTMLElement | null; since: number }>({ el: null, since: 0 });

  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>(".on");
      if (!on) return setPill(null);
      if (row.current.el !== on) row.current = { el: on, since: performance.now() };
      const box = on.getBoundingClientRect();
      const base = el.getBoundingClientRect();
      lastPill = {
        top: box.top - base.top + el.scrollTop,
        left: box.left - base.left,
        width: box.width,
        height: box.height,
        borderRadius: getComputedStyle(on).borderRadius,
      };
      // It slides to a new row, but stays right on its row while a menu above opens or closes.
      const slides = performance.now() - row.current.since < 260;
      setPill(slides ? lastPill : { ...lastPill, transition: "none" });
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
  // The student's home page is a starting point, so the way to their courses is already open there
  if (pathMatches(location, "/student/dashboard")) open.learning = true;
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

/** Says what a click switches to, like the other rows say where they lead. */
function ThemeRow({ collapsed }: { collapsed: boolean }) {
  const { theme, toggle } = useColorTheme();
  const label = theme === "dark" ? "Light theme" : "Dark theme";
  const button = (
    <button type="button" className="ni" onClick={toggle} aria-label={collapsed ? label : undefined}>
      <NavIcon name={theme === "dark" ? "sun" : "moon"} />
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
          <ChevronRight className={cn("rail-chevron", open && "down")} strokeWidth={2.4} aria-hidden />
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

  // A student's menu only has what their plan opens. A certificate they already earned stays within reach.
  const { hasAny } = useStudentFeatures();
  const hasStudyPlan = hasAny("studyplan");
  const hasPractice = hasAny("practice");
  const hasExams = hasAny("exams");
  const { data: earned } = useQuery<{ certificates: unknown[] }>({
    queryKey: ["/api/certificates/mine"],
    enabled: user?.role === "student" && !hasAny("certificate"),
  });
  const hasCertificates = hasAny("certificate") || !!earned?.certificates.length;

  const menuItems: NavItemData[] = useMemo(() => {
    if (isAdmin) {
      return [
        {
          id: "dashboard",
          label: "Dashboard",
          href: "/admin/dashboard",
          icon: <NavIcon name="home" />,
        },
        {
          id: "academics",
          label: "Academics",
          icon: <NavIcon name="learn" />,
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
          icon: <NavIcon name="people" />,
          children: [
            { id: "students-list", label: "All Students", href: "/admin/students" },
            { id: "batches", label: "Batches", href: "/admin/batches" },
          ],
        },
        {
          id: "announcements",
          label: "Announcements",
          href: "/admin/announcements",
          icon: <NavIcon name="megaphone" />,
        },
        {
          id: "discussions",
          label: "Discussions",
          href: "/discussions",
          icon: <NavIcon name="chat" />,
        },
        {
          id: "packages",
          label: "Packages & Sales",
          href: "/admin/packages",
          icon: <NavIcon name="bag" />,
        },
        {
          id: "reports",
          label: "Reports",
          href: "/admin/reports",
          icon: <NavIcon name="chart" />,
        },
        // Theme Studio hidden from the nav (route /admin/theme-studio still exists).
      ];
    }

    return [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/student/dashboard",
        icon: <NavIcon name="home" />,
      },
      {
        id: "learning",
        label: "Learning",
        icon: <NavIcon name="learn" />,
        children: [
          { id: "my-courses", label: "My Courses", href: "/student/my-courses" },
          ...(hasStudyPlan ? [{ id: "study-plan", label: "Study plan", href: "/student/study-plan" }] : []),
          ...(hasPractice ? [{ id: "practice", label: "Practice test", href: "/student/practice" }] : []),
          ...(hasExams ? [{ id: "upcoming", label: "My Exams", href: "/student/upcoming-exams" }] : []),
          { id: "results", label: "Results", href: "/student/results" },
          ...(hasCertificates ? [{ id: "certificates", label: "Certificates", href: "/student/certificates" }] : []),
        ],
      },
      {
        id: "discussions",
        label: "Discussions",
        href: "/discussions",
        icon: <NavIcon name="chat" />,
      },
      {
        id: "notifications",
        label: "Notifications",
        href: "/student/notifications",
        icon: <NavIcon name="bell" />,
      },
      ...(hasShop
        ? [
            {
              id: "shop",
              label: "Shop",
              href: "/student/shop",
              icon: <NavIcon name="bag" />,
            },
          ]
        : []),
      {
        id: "ai",
        label: ASSISTANT,
        href: "/student/ai-assistant",
        icon: <NavIcon name="robot" />,
      },
    ];
  }, [isAdmin, hasShop, hasStudyPlan, hasPractice, hasExams, hasCertificates]);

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

  // The words fade in only when the menu was just widened, not on every page.
  const wasCollapsed = useRef(false);
  if (collapsed) wasCollapsed.current = true;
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
  const planUntil = plan && shop?.currentUntil ? new Date(shop.currentUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : null;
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
    <div className={cn("rail", collapsed && !isMobile && "is-collapsed", !collapsed && wasCollapsed.current && "unfolded")}>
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
        {/* One card for the person and their plan. The medal is its own link, so it sits beside the menu button, not inside it. */}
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
                    {plan ? (
                      <span className={cn("rail-plan-name", plan.id)}>{planUntil ? `${plan.label}, until ${planUntil}` : `${plan.label} plan`}</span>
                    ) : (
                      <span className={cn("rail-role", isAdmin && "admin")}>{roleLabel}</span>
                    )}
                  </span>
                  {plan ? null : <ChevronsUpDown className="rail-account-chev" strokeWidth={2} aria-hidden />}
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          {plan && !collapsed ? (
            <Link href={planHref} onClick={handleNavigate} className="rail-plan" title={`See what ${plan.label} includes`}>
              <PlanEmblem plan={plan.id} size={46} />
              <span className="sr-only">{plan.label} plan, see what it includes</span>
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
            <Link href={profileHref} onClick={handleNavigate}>
              <UserRound strokeWidth={2} aria-hidden />
              My profile
            </Link>
          </DropdownMenuItem>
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
        <div className={cn("rail-backdrop", mobileOpen && "open")} onClick={onMobileClose} aria-hidden />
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
