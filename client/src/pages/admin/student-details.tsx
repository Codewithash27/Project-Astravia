import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useParams, Link } from "wouter";
import { format } from "date-fns";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { ModuleAccessDialog, moduleSummary, type CourseModule, type ModuleMode } from "@/components/courses/module-access-dialog";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  GraduationCap,
  Award,
  Eye,
  EyeOff,
  Key,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Cake,
  School,
  User,
  Copy,
  ArrowUpRight,
  Layers,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { getProfilePhotoSrc } from "@/lib/profile-photo";

export default function StudentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const studentId = parseInt(id);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [showAllCourses, setShowAllCourses] = useState(false);
  const [tab, setTab] = useState<"courses" | "batches" | "exams">("courses");
  const COURSE_PREVIEW_LIMIT = 6;

  // Enhanced Interfaces with password field
  interface User {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    mobileNumber: string;
    gender?: string;
    dateOfBirth: string;
    profilePhoto?: string;
    educationLevel: string;
    schoolCollege: string;
    yearOfStudy: string;
    role: string;
    password?: string;
    createdAt?: string;
    lastLogin?: string;
  }

  interface Course {
    id: number;
    title: string;
    description: string;
    category: string;
    difficulty: string;
    duration: number;
    thumbnail?: string;
  }

  interface Enrollment {
    id: number;
    userId: number;
    courseId: number;
    enrolledAt: string;
    completedAt?: string;
    progress: number;
  }

  interface Batch {
    id: number;
    name: string;
    batchCode: string;
    courseId: number;
    trainerId: number;
    startDate: string;
    batchTime: string;
    description: string | null;
    maxStudents: number | null;
    isActive: boolean;
  }

  interface BatchEnrollment {
    id: number;
    batchId: number;
    userId: number;
    enrolledAt: string;
    enrolledBy: number;
    status: string;
  }

  interface Exam {
    id: number;
    title: string;
    description: string;
    courseId: number;
    duration: number;
    startTime: string;
    endTime: string;
    maxAttempts: number;
  }

  interface ExamAttempt {
    id: number;
    userId: number;
    examId: number;
    startedAt: string;
    completedAt?: string;
    score?: number | null;
    maxScore?: number | null;
  }

  // Fetch the student details
  const { data: student, isLoading: isLoadingStudent } = useQuery<User>({
    queryKey: [`/api/users/${studentId}`],
    enabled: !!studentId,
  });

  // Fetch all courses
  const { data: allCourses = [], isLoading: isLoadingCourses } = useQuery<Course[]>({
    queryKey: ['/api/courses'],
  });

  // Fetch student's course enrollments
  const { data: enrollments = [], isLoading: isLoadingEnrollments } = useQuery<Enrollment[]>({
    queryKey: [`/api/enrollments/user/${studentId}`],
    enabled: !!studentId,
  });

  // Which modules of each course are open for this student
  const queryClient = useQueryClient();
  const { data: moduleRules = [] } = useQuery<
    {
      courseId: number;
      paid: boolean;
      inherited: number[] | null;
      allowed: number[] | null;
      mode: ModuleMode;
      modules: CourseModule[];
    }[]
  >({
    queryKey: [`/api/admin/students/${studentId}/modules`],
    enabled: !!studentId,
  });
  const [moduleCourseId, setModuleCourseId] = useState<number | null>(null);
  const moduleRule = moduleRules.find((r) => r.courseId === moduleCourseId);
  const moduleMutation = useMutation({
    mutationFn: async ({ courseId, mode, ids }: { courseId: number; mode: ModuleMode; ids: number[] }) =>
      apiRequest("PUT", `/api/admin/students/${studentId}/modules`, {
        courseId,
        mode,
        ...(mode === "pick" ? { moduleIds: ids } : {}),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [`/api/admin/students/${studentId}/modules`] }),
        queryClient.invalidateQueries({ queryKey: [`/api/enrollments/user/${studentId}`] }),
      ]);
      setModuleCourseId(null);
      toast({ title: "Module access saved", description: "It applies to this student right away." });
    },
    onError: (error: Error) =>
      toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  // Fetch all batches
  const { data: allBatches = [], isLoading: isLoadingBatches } = useQuery<Batch[]>({
    queryKey: ['/api/batches'],
  });

  // Fetch student's batch enrollments
  const { data: batchEnrollments = [], isLoading: isLoadingBatchEnrollments } = useQuery<BatchEnrollment[]>({
    queryKey: [`/api/batch-enrollments/user/${studentId}`],
    enabled: !!studentId,
  });

  // Fetch exam attempts
  const { data: examAttempts = [], isLoading: isLoadingExamAttempts } = useQuery<ExamAttempt[]>({
    queryKey: [`/api/exam-attempts/user/${studentId}`],
    enabled: !!studentId,
  });

  // Fetch all exams
  const { data: allExams = [], isLoading: isLoadingExams } = useQuery<Exam[]>({
    queryKey: ['/api/exams'],
  });

  // Copy password to clipboard
  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: "Copied to clipboard",
      description: "Temporary password copied. Share it with the student privately.",
    });
  };

  const resetPassword = useMutation({
    mutationFn: async (userId: number) => {
      const res = await apiRequest("POST", `/api/admin/users/${userId}/reset-password`);
      return (await res.json()) as { tempPassword: string };
    },
    onSuccess: (data) => {
      setTempPassword(data.tempPassword);
      setShowPassword(true);
      setConfirmReset(false);
      toast({ title: "Password reset", description: "The old password no longer works." });
    },
    onError: (error: Error) => {
      toast({ title: "Reset failed", description: error.message, variant: "destructive" });
    },
  });

  // Get enrolled courses
  const enrolledCourses = allCourses.filter(course => 
    enrollments.some(enrollment => enrollment.courseId === course.id)
  );

  // Get enrolled batches with course info
  const enrolledBatches = allBatches.filter(batch => 
    batchEnrollments.some(enrollment => enrollment.batchId === batch.id)
  );

  // Get exam attempts with exam info
  const studentExamAttempts = examAttempts.map(attempt => {
    const exam = allExams.find(e => e.id === attempt.examId);
    return {
      ...attempt,
      exam: exam ? exam : undefined,
    };
  });

  // Get completion stats
  const completedCourses = enrollments.filter(e => e.completedAt).length;
  const averageProgress = enrollments.length > 0 
    ? enrollments.reduce((sum, e) => sum + e.progress, 0) / enrollments.length 
    : 0;
  
  // score is raw marks; maxScore is the total. Only attempts with both can be shown as a percent.
  const scorePercent = (a: { score?: number | null; maxScore?: number | null }) =>
    typeof a.score === "number" && typeof a.maxScore === "number" && a.maxScore > 0
      ? Math.round((a.score / a.maxScore) * 100)
      : null;
  const scoredPercents = studentExamAttempts
    .map(scorePercent)
    .filter((p): p is number => p !== null);
  const averageScore =
    scoredPercents.length > 0
      ? scoredPercents.reduce((sum, p) => sum + p, 0) / scoredPercents.length
      : null;

  const isLoading =
    isLoadingStudent ||
    isLoadingCourses ||
    isLoadingEnrollments ||
    isLoadingBatches ||
    isLoadingBatchEnrollments ||
    isLoadingExams ||
    isLoadingExamAttempts;

  if (isLoading) {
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

  if (!student) {
    return (
      <DashboardLayout>
        <div className="dsh res">
          <div className="lib-state res-state">
            <h2>
              Student not found
            </h2>
            <p className="lib-state-sub">The account may have been removed, or the link is wrong.</p>
            <Link href="/admin/students" className="dsh-btn lime">
              <ArrowLeft size={16} aria-hidden />
              Back to students
            </Link>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const fullName = `${student.firstName} ${student.lastName}`;
  const scoreTone = (score: number) => (score >= 80 ? "lime" : score >= 60 ? "cyan" : "rose");
  const levelTone = (level: string) =>
    level === "Beginner" ? "lime" : level === "Intermediate" ? "cyan" : "violet";

  const facts = [
    { icon: User, label: "Username", value: student.username },
    { icon: Phone, label: "Mobile", value: student.mobileNumber },
    ...(student.gender ? [{ icon: User, label: "Gender", value: student.gender }] : []),
    {
      icon: Cake,
      label: "Date of birth",
      value: student.dateOfBirth ? format(new Date(student.dateOfBirth), "d MMM yyyy") : "—",
    },
    { icon: School, label: "Education", value: student.educationLevel },
    { icon: School, label: "School", value: student.schoolCollege },
    { icon: GraduationCap, label: "Year", value: student.yearOfStudy },
  ];

  const stats = [
    { label: "Courses", value: enrolledCourses.length, tone: "violet" },
    { label: "Batches", value: enrolledBatches.length, tone: "cyan" },
    { label: "Completed", value: completedCourses, tone: "lime" },
    { label: "Avg progress", value: `${Math.round(averageProgress)}%`, tone: "amber" },
    { label: "Exam attempts", value: studentExamAttempts.length, tone: "violet" },
    { label: "Avg score", value: averageScore !== null ? `${Math.round(averageScore)}%` : "N/A", tone: "lime" },
  ];

  const tabs = [
    { id: "courses" as const, label: "Courses", icon: BookOpen, count: enrolledCourses.length },
    { id: "batches" as const, label: "Batches", icon: CalendarDays, count: enrolledBatches.length },
    { id: "exams" as const, label: "Exams", icon: Award, count: studentExamAttempts.length },
  ];

  const visibleCourses = showAllCourses ? enrolledCourses : enrolledCourses.slice(0, COURSE_PREVIEW_LIMIT);

  return (
    <DashboardLayout>
      <div className="dsh res sdt">
        <header className="res-head">
          <div className="bdt-headline">
            <div className="bdt-titlerow">
              <MobileMenuButton />
              <ActionTooltip label="Back to students" side="bottom" className="course-tip">
                <Link href="/admin/students" className="bdt-back" aria-label="Back to students">
                  <ArrowLeft size={18} aria-hidden />
                </Link>
              </ActionTooltip>
              <h1 className="res-title bdt-title">{fullName}</h1>
            </div>
            <div className="bdt-meta">
              <span className="res-chip lime">{student.role}</span>
              <span>
                <Mail size={14} aria-hidden />
                {student.email}
              </span>
              <span>
                <User size={14} aria-hidden />@{student.username}
              </span>
            </div>
          </div>
        </header>

        <div className="sdt-grid">
          <aside className="dsh-card sdt-profile">
            <div className="sdt-id">
              <Avatar className="sdt-avatar">
                {student.profilePhoto ? (
                  <AvatarImage src={getProfilePhotoSrc(student.profilePhoto) || undefined} alt={fullName} />
                ) : null}
                <AvatarFallback className="sdt-avatar-fb">
                  {student.firstName.charAt(0)}
                  {student.lastName.charAt(0)}
                </AvatarFallback>
              </Avatar>
              <div>
                <strong>{fullName}</strong>
                <small>{student.schoolCollege || "Student"}</small>
              </div>
            </div>

            <div className="sdt-pass">
              <span className="k">
                <Key size={13} aria-hidden /> Password
              </span>
              {tempPassword ? (
                <>
                  <div>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={tempPassword}
                      readOnly
                      aria-label="Temporary password"
                    />
                    <ActionTooltip label={showPassword ? "Hide" : "Show"} className="course-tip">
                      <button
                        type="button"
                        className="bat-icon"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Copy" className="course-tip">
                      <button
                        type="button"
                        className="bat-icon"
                        aria-label="Copy temporary password"
                        onClick={() => copyToClipboard(tempPassword)}
                      >
                        <Copy size={15} aria-hidden />
                      </button>
                    </ActionTooltip>
                  </div>
                  <p className="sdt-pass-note">
                    Shown only once. The student must set a new password when they next sign in.
                  </p>
                </>
              ) : confirmReset ? (
                <>
                  <p className="sdt-pass-note">
                    Reset {student.firstName}&apos;s password? Their current password stops working right away.
                  </p>
                  <div className="sdt-pass-actions">
                    <button
                      type="button"
                      className="dsh-btn ghost"
                      onClick={() => setConfirmReset(false)}
                      disabled={resetPassword.isPending}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="dsh-btn lime"
                      onClick={() => resetPassword.mutate(student.id)}
                      disabled={resetPassword.isPending}
                    >
                      {resetPassword.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <KeyRound size={15} aria-hidden />}
                      {resetPassword.isPending ? "Resetting..." : "Reset now"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="sdt-pass-note">Passwords are stored encrypted, so nobody can see them.</p>
                  <button type="button" className="dsh-btn ghost sdt-pass-btn" onClick={() => setConfirmReset(true)}>
                    <KeyRound size={15} aria-hidden />
                    Reset password
                  </button>
                </>
              )}
            </div>

            <dl className="bdt-facts">
              {facts.map((row) => (
                <div key={row.label}>
                  <dt>
                    <row.icon size={14} aria-hidden /> {row.label}
                  </dt>
                  <dd title={row.value || undefined}>{row.value || "—"}</dd>
                </div>
              ))}
            </dl>
          </aside>

          <div className="sdt-main">
            <div className="sdt-stats">
              {stats.map((s) => (
                <div key={s.label} className={cn("rpt-mini", s.tone)}>
                  <span className="k">{s.label}</span>
                  <strong>{s.value}</strong>
                </div>
              ))}
            </div>

            <div className="res-tabs rpt-tabs" role="tablist" aria-label="Student sections">
              {tabs.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    className={cn("res-pill", tab === t.id && "on")}
                    onClick={() => setTab(t.id)}
                  >
                    <Icon size={15} aria-hidden />
                    {t.label}
                    <span className="res-count">{t.count}</span>
                  </button>
                );
              })}
            </div>

            {tab === "courses" &&
              (enrolledCourses.length === 0 ? (
                <div className="rpt-empty">No courses enrolled yet.</div>
              ) : (
                <>
                  <div className="sdt-courses">
                    {visibleCourses.map((course) => {
                      const enrollment = enrollments.find((e) => e.courseId === course.id);
                      const progress = enrollment?.progress || 0;
                      return (
                        <article key={course.id} className="sdt-course">
                          <div className="sdt-course-top">
                            <h3>{course.title}</h3>
                            <span className={cn("res-chip", levelTone(course.difficulty))}>{course.difficulty}</span>
                          </div>
                          <p>
                            {course.category} · {course.duration} weeks
                            {enrollment ? ` · ${format(new Date(enrollment.enrolledAt), "d MMM yyyy")}` : ""}
                          </p>
                          <div className="sdt-progress">
                            <span className="rpt-track" aria-hidden>
                              <i style={{ width: `${Math.max(progress, progress > 0 ? 2 : 0)}%` }} />
                            </span>
                            <b>{progress}%</b>
                          </div>
                          {(() => {
                            const rule = moduleRules.find((r) => r.courseId === course.id);
                            if (!rule || rule.modules.length === 0) return null;
                            const label = moduleSummary(rule.allowed, rule.modules);
                            return rule.paid ? (
                              <span className="mac-paid">
                                <Layers size={14} aria-hidden />
                                {label} · Paid
                              </span>
                            ) : (
                              <button
                                type="button"
                                className={cn("mac-open", rule.allowed && "some")}
                                aria-label={`Change modules for ${course.title}`}
                                onClick={() => setModuleCourseId(course.id)}
                              >
                                <Layers size={14} aria-hidden />
                                {label}
                                {rule.mode !== "inherit" ? " · Custom" : ""}
                              </button>
                            );
                          })()}
                          <Link href={`/admin/courses/${course.id}/progress`} className="dsh-btn ghost sm sdt-open">
                            View progress
                            <ArrowUpRight size={14} aria-hidden />
                          </Link>
                        </article>
                      );
                    })}
                  </div>
                  {enrolledCourses.length > COURSE_PREVIEW_LIMIT ? (
                    <button
                      type="button"
                      className="dsh-btn ghost sm sdt-more"
                      onClick={() => setShowAllCourses((v) => !v)}
                    >
                      {showAllCourses ? "Show less" : `Show all ${enrolledCourses.length}`}
                    </button>
                  ) : null}
                </>
              ))}

            {tab === "batches" &&
              (enrolledBatches.length === 0 ? (
                <div className="rpt-empty">Not enrolled in any batches.</div>
              ) : (
                <ul className="rpt-list">
                  {enrolledBatches.map((batch, i) => {
                    const batchEnrollment = batchEnrollments.find((be) => be.batchId === batch.id);
                    const course = allCourses.find((c) => c.id === batch.courseId);
                    return (
                      <li key={batch.id}>
                        <span className={cn("bat-avatar", `t${i % 4}`)}>
                          {batch.name
                            .split(/\s+/)
                            .map((w) => w[0])
                            .join("")
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                        <div className="rpt-list-copy">
                          <strong>{batch.name}</strong>
                          <small>
                            {batch.batchCode} · {course?.title || "Unknown course"} · Starts{" "}
                            {format(new Date(batch.startDate), "d MMM yyyy")}
                          </small>
                        </div>
                        <span className={cn("res-chip", batchEnrollment?.status === "active" ? "lime" : "muted")}>
                          {batchEnrollment?.status || "Unknown"}
                        </span>
                        <ActionTooltip label="Open batch" className="course-tip">
                          <Link href={`/admin/batches/${batch.id}`} className="bat-icon" aria-label={`Open ${batch.name}`}>
                            <ArrowUpRight size={16} aria-hidden />
                          </Link>
                        </ActionTooltip>
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === "exams" &&
              (studentExamAttempts.length === 0 ? (
                <div className="rpt-empty">No exam attempts yet.</div>
              ) : (
                <ul className="rpt-list">
                  {studentExamAttempts.map((attempt) => {
                    const exam = attempt.exam;
                    const course = exam ? allCourses.find((c) => c.id === exam.courseId) : null;
                    const isCompleted = !!attempt.completedAt;
                    const percent = scorePercent(attempt);
                    return (
                      <li key={attempt.id}>
                        <span
                          className={cn("sdt-score", percent !== null ? scoreTone(percent) : "none")}
                          title={percent !== null ? `${attempt.score} / ${attempt.maxScore} marks` : "Not graded yet"}
                        >
                          {percent !== null ? `${percent}%` : "—"}
                        </span>
                        <div className="rpt-list-copy">
                          <strong>{exam?.title || "Unknown exam"}</strong>
                          <small>
                            {percent !== null ? `${attempt.score}/${attempt.maxScore} marks · ` : isCompleted ? "Awaiting grading · " : ""}
                            {course?.title || "Unknown course"} · Started {format(new Date(attempt.startedAt), "d MMM yyyy")}
                          </small>
                        </div>
                        <span className={cn("res-chip", isCompleted ? "lime" : "amber")}>
                          {isCompleted ? "Completed" : "In progress"}
                        </span>
                        {exam ? (
                          <ActionTooltip label="Go to exams" className="course-tip">
                            <Link href="/admin/exams" className="bat-icon" aria-label="Go to exams">
                              <ArrowUpRight size={16} aria-hidden />
                            </Link>
                          </ActionTooltip>
                        ) : (
                          <button type="button" className="bat-icon" disabled aria-label="Exam unavailable">
                            <ArrowUpRight size={16} aria-hidden />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
          </div>
        </div>
        <ModuleAccessDialog
          open={!!moduleRule}
          onOpenChange={(open) => !open && setModuleCourseId(null)}
          courseTitle={allCourses.find((c) => c.id === moduleCourseId)?.title ?? ""}
          target={`${student.firstName} ${student.lastName}`}
          modules={moduleRule?.modules ?? []}
          mode={moduleRule?.mode ?? "inherit"}
          selected={moduleRule?.allowed ?? null}
          inheritLabel={
            moduleRule
              ? `${moduleSummary(moduleRule.inherited, moduleRule.modules)}, from their batch or course assignment`
              : ""
          }
          saving={moduleMutation.isPending}
          onSave={(mode, ids) => moduleCourseId && moduleMutation.mutate({ courseId: moduleCourseId, mode, ids })}
        />
      </div>
    </DashboardLayout>
  );
}
