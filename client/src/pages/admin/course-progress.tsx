import { useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { StatCard } from "@/components/dashboard/stat-card";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { ArrowLeft, ArrowUpRight, BookOpen, CheckCircle2, Clock, AlertTriangle, Search } from "lucide-react";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";

interface Course {
  id: number;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  duration: number;
  tenantId: number;
}

interface StudentProgress {
  user: {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    profilePhoto?: string;
  };
  enrollment: {
    id: number;
    userId: number;
    courseId: number;
    enrolledAt?: string;
    enrollmentDate?: string;
    progress: number;
  };
  completedLessonCount: number;
}

interface ProgressData {
  courseId: number;
  totalEnrollments: number;
  studentProgress: StudentProgress[];
}

type StatusId = "all" | "completed" | "progress" | "started";

function statusOf(progress: number): Exclude<StatusId, "all"> {
  if (progress >= 100) return "completed";
  if (progress >= 50) return "progress";
  return "started";
}

const STATUS_META = {
  completed: { label: "Completed", tone: "lime", icon: CheckCircle2 },
  progress: { label: "In progress", tone: "cyan", icon: Clock },
  started: { label: "Just started", tone: "amber", icon: AlertTriangle },
} as const;

export default function AdminCourseProgress() {
  // Route is /admin/courses/:id/progress — read the id param, not the last URL segment.
  const params = useParams<{ id: string }>();
  const courseId = Number.parseInt(params.id ?? "", 10) || 0;
  const [status, setStatus] = useState<StatusId>("all");
  const [search, setSearch] = useState("");

  const { data: course, isLoading: isLoadingCourse } = useQuery<Course>({
    queryKey: [`/api/courses/${courseId}`],
    enabled: !!courseId,
  });

  const { data: progressData, isLoading: isLoadingProgress } = useQuery<ProgressData>({
    queryKey: [`/api/admin/course-progress/${courseId}`],
    enabled: !!courseId,
  });

  const students = useMemo(
    () =>
      [...(progressData?.studentProgress ?? [])].sort(
        (a, b) => (b.enrollment.progress || 0) - (a.enrollment.progress || 0)
      ),
    [progressData]
  );

  const counts = useMemo(() => {
    const c = { completed: 0, progress: 0, started: 0 };
    students.forEach((s) => {
      c[statusOf(s.enrollment.progress || 0)] += 1;
    });
    return c;
  }, [students]);

  const averageProgress = students.length
    ? Math.round(students.reduce((sum, s) => sum + (s.enrollment.progress || 0), 0) / students.length)
    : 0;
  const completionRate = students.length ? Math.round((counts.completed / students.length) * 100) : 0;

  const query = search.trim().toLowerCase();
  const visible = students.filter((s) => {
    if (status !== "all" && statusOf(s.enrollment.progress || 0) !== status) return false;
    if (!query) return true;
    return `${s.user.firstName} ${s.user.lastName} ${s.user.email} ${s.user.username}`.toLowerCase().includes(query);
  });

  const pills: { id: StatusId; label: string; count: number }[] = [
    { id: "all", label: "All", count: students.length },
    { id: "completed", label: "Completed", count: counts.completed },
    { id: "progress", label: "In progress", count: counts.progress },
    { id: "started", label: "Just started", count: counts.started },
  ];

  if (courseId && (isLoadingCourse || isLoadingProgress)) {
    return (
      <DashboardLayout>
        <div className="dsh res">
          <div className="res-list">
            <DashSkeleton tall />
            <DashSkeleton />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!course) {
    return (
      <DashboardLayout>
        <div className="dsh res">
          <div className="lib-state res-state">
            <BookOpen size={34} className="bdt-state-icon" aria-hidden />
            <h2>
              Course not found
            </h2>
            <p className="lib-state-sub">
              The course you're looking for doesn't exist or you don't have access to it.
            </p>
            <Link href="/admin/courses" className="dsh-btn lime">
              <ArrowLeft size={16} aria-hidden />
              Back to courses
            </Link>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="dsh res cpg">
        <header className="res-head page-band">
          <div className="bdt-headline">
            <div className="bdt-titlerow">
              <MobileMenuButton />
              <ActionTooltip label="Back to courses" side="bottom" className="course-tip">
                <Link href="/admin/courses" className="bdt-back" aria-label="Back to courses">
                  <ArrowLeft size={18} aria-hidden />
                </Link>
              </ActionTooltip>
              <h1 className="res-title bdt-title">{course.title}</h1>
            </div>
            <div className="bdt-meta">
              {course.difficulty ? <span className="res-chip violet">{course.difficulty}</span> : null}
              {course.category ? <span>{course.category}</span> : null}
              {course.duration ? (
                <span>
                  <Clock size={14} aria-hidden />
                  {course.duration} weeks
                </span>
              ) : null}
            </div>
          </div>
        </header>

        {students.length === 0 ? (
          <div className="lib-state res-state">
            <h2>
              No students enrolled
            </h2>
            <p className="lib-state-sub">There are no students enrolled in this course yet.</p>
          </div>
        ) : (
          <>
            <div className="res-kpis">
              <StatCard label="Students" value={progressData?.totalEnrollments ?? students.length} hint="Enrolled in this course" tone="violet" />
              <StatCard label="Avg progress" value={`${averageProgress}%`} hint="Across all students" tone="cyan" />
              <StatCard label="Completion" value={`${completionRate}%`} hint="Finished the course" tone="lime" />
              <StatCard label="Completed" value={counts.completed} hint={`Of ${students.length} students`} tone="amber" />
            </div>

            <div className="tbl dsh-card dt-card">
            <div className="cmt-card-head">
              <div className="crt-tabs" role="group" aria-label="Filter by status">
                {pills.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={status === p.id}
                    className={cn(status === p.id && "on")}
                    onClick={() => setStatus(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <label className="res-search crt-search">
                <Search strokeWidth={2} aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search students..."
                  aria-label="Search students"
                />
              </label>
            </div>

            {visible.length === 0 ? (
              <div className="rpt-empty">No students match this filter.</div>
            ) : (
              <table className="dt">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Progress</th>
                    <th scope="col">Lessons</th>
                    <th scope="col">Enrolled</th>
                    <th scope="col">Status</th>
                    <th scope="col">Open</th>
                  </tr>
                </thead>
                <tbody>
                {visible.map((s) => {
                  const progress = s.enrollment.progress || 0;
                  const meta = STATUS_META[statusOf(progress)];
                  const Icon = meta.icon;
                  const enrolled = s.enrollment.enrolledAt ?? s.enrollment.enrollmentDate;
                  const name = `${s.user.firstName} ${s.user.lastName}`;
                  return (
                    <tr key={s.user.id}>
                      <td>
                      <Link href={`/admin/students/${s.user.id}`} className="bat-name">
                        <Avatar className="cpg-avatar">
                          {s.user.profilePhoto ? (
                            <AvatarImage src={getProfilePhotoSrc(s.user.profilePhoto) || undefined} alt={name} />
                          ) : null}
                          <AvatarFallback className="cpg-avatar-fb">
                            {`${s.user.firstName.charAt(0)}${s.user.lastName.charAt(0)}`.toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span>
                          <strong>{name}</strong>
                          <small>{s.user.email}</small>
                        </span>
                      </Link>
                      </td>
                      <td className="mid prog">
                        <b>{progress}% done</b>
                        <span className="rpt-track" aria-hidden>
                          <i style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
                        </span>
                      </td>
                      <td className="lo">
                        <b>{s.completedLessonCount}</b>
                        <small>{s.completedLessonCount === 1 ? "lesson done" : "lessons done"}</small>
                      </td>
                      <td className="lo">
                        <b>{enrolled ? format(new Date(enrolled), "d MMM yyyy") : "—"}</b>
                        <small>Enrolled</small>
                      </td>
                      <td className="mid">
                        <span className={cn("res-chip", meta.tone)}>
                          <Icon size={12} aria-hidden />
                          {meta.label}
                        </span>
                      </td>
                      <td className="act">
                        <span>
                        <ActionTooltip label="Student profile" className="course-tip">
                          <Link href={`/admin/students/${s.user.id}`} className="crt-icon" aria-label={`Open ${name}`}>
                            <ArrowUpRight size={16} aria-hidden />
                          </Link>
                        </ActionTooltip>
                        </span>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            )}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
