import { useEffect, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, FileText, Megaphone, Plus, UserPlus } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { BatchesCard, CourseAverages, ExamsCard, MoneyCard, NewStudents, PlanStrip, StudyingCard, WaitingCard, type AdminHome } from "@/components/dashboard/admin-cards";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Card } from "@/components/dashboard/student-cards";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useNow } from "@/hooks/use-now";
import { getFirstName, getTimeGreeting } from "@/lib/greeting";
import { apiRequest } from "@/lib/queryClient";

const create = [
  { href: "/admin/courses?new", label: "New course", icon: BookOpen },
  { href: "/admin/exams?new", label: "New exam", icon: FileText },
  { href: "/admin/students?new", label: "New student", icon: UserPlus },
  { href: "/admin/announcements?new", label: "New announcement", icon: Megaphone },
];
const zone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);

function CreateMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="ha-add" aria-label="Create new" title="Create new"><Plus strokeWidth={2.4} aria-hidden /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="dsh-menu">
        {create.map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild className="dsh-menu-item">
            <Link href={href}><Icon aria-hidden />{label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const now = useNow();
  const isMobile = useIsMobile();
  const greeting = `${getTimeGreeting(new Date(now).getHours()).text}, ${getFirstName(user?.firstName || user?.username || "there")}`;
  const { data, isError, refetch } = useQuery<AdminHome>({ queryKey: [`/api/admin/home?zone=${zone}`], enabled: !!user, staleTime: 0, refetchInterval: 60_000 });

  useEffect(() => {
    if (!user) return;
    apiRequest("POST", "/api/activity-logs", { activityType: "dashboard_view", resourceId: 0, resourceType: "dashboard" }).catch(() => undefined);
  }, [user]);

  const page = (body: ReactNode) => (
    <DashboardLayout>
      <div className="hm">
        {isMobile && (
          <header className="hm-top ha-bar">
            <MobileMenuButton />
            <CreateMenu />
          </header>
        )}
        {body}
      </div>
    </DashboardLayout>
  );

  if (!data && isError) {
    return page(
      <Card className="hm-note">
        <h2>Your dashboard did not load</h2>
        <p>Check your connection and try again.</p>
        <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
      </Card>,
    );
  }
  if (!data) {
    return page(
      <div className="ha-grid" aria-busy="true" aria-label="Loading">
        {[[4, 3], [1, 4, 3], [4, 1, 4]].map((col, i) => (
          <div key={i} className="ha-col">{col.map((size, k) => <div key={k} className="hm-card hm-wait" style={{ flex: size }}>{i + k === 0 && <h1>{greeting}</h1>}</div>)}</div>
        ))}
      </div>,
    );
  }
  return page(
    <div className="ha-grid">
      <div className="ha-col">
        <MoneyCard sales={data.sales} now={new Date(now)} greeting={greeting} action={!isMobile && <CreateMenu />} />
        <WaitingCard waiting={data.waiting} />
      </div>
      <div className="ha-col">
        <CourseAverages courses={data.courses} />
        <StudyingCard studying={data.studying} />
        <BatchesCard batches={data.batches} />
      </div>
      <div className="ha-col">
        <ExamsCard exams={data.exams} now={now} />
        <PlanStrip counts={data.plans} />
        <NewStudents students={data.newest} />
      </div>
    </div>,
  );
}
