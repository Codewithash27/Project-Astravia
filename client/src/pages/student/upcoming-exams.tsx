import { useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { useClientPagination } from "@/hooks/use-client-pagination";
import {
  BookOpen,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  LayoutGrid,
  List,
  Lock,
  Menu,
  Search,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSidebar } from "@/hooks/use-sidebar";
import { UpgradeHint } from "@/components/shop/upgrade-hint";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { cn } from "@/lib/utils";
import { examPhase, examWhen } from "@shared/exam-window";
import { useNow } from "@/hooks/use-now";
import { normalizeExamType, parseMcqScoreFromFeedback } from "@/lib/exam-mcq";

type ExamStatus = "scheduled" | "available" | "in_progress" | "attempted" | "closed";
type StatusFilter = "all" | ExamStatus;

type ExamState = {
  status: ExamStatus;
  label: string;
  tone: "lime" | "violet" | "amber" | "muted" | "rose";
  canStart: boolean;
  buttonLabel: string;
};

function getCompletedAttempt(examAttempts: any[], examId: number) {
  return (examAttempts as any[]).find((a) => Number(a.examId) === Number(examId) && a.completedAt);
}

function attemptScoreLabel(exam: any, attempt: any | undefined): string | null {
  // written papers have marks only after a teacher has checked them
  if (!attempt || (normalizeExamType(exam?.examType) !== "mcq" && !attempt.reviewedAt)) return null;
  if (attempt.score != null && attempt.maxScore > 0) {
    const pct = Math.round((Number(attempt.score) / Number(attempt.maxScore)) * 100);
    return `${attempt.score}/${attempt.maxScore} · ${pct}%`;
  }
  const parsed = parseMcqScoreFromFeedback(attempt.feedback);
  if (parsed) return `${parsed.score}/${parsed.maxScore} · ${parsed.percent}%`;
  return null;
}

function hasCompletedAttempt(examAttempts: any[], examId: number) {
  return examAttempts.some((attempt) => Number(attempt.examId) === Number(examId) && attempt.completedAt);
}

function openAttempt(examAttempts: any[], examId: number) {
  return examAttempts.find((attempt) => Number(attempt.examId) === Number(examId) && !attempt.completedAt);
}

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "available", label: "Available" },
  { id: "scheduled", label: "Scheduled" },
  { id: "in_progress", label: "In progress" },
  { id: "attempted", label: "Attempted" },
  { id: "closed", label: "Closed" },
];

export default function StudentUpcomingExams() {
  const isMobile = useIsMobile();
  const { setMobileOpen } = useSidebar();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [view, setView] = useState<"grid" | "list">("grid");
  const { toast } = useToast();
  const now = useNow();

  const { data: exams = [], isLoading: isLoadingExams } = useQuery({
    queryKey: ["/api/exams"],
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["/api/courses"],
  });

  const { data: examAttempts = [] } = useQuery({
    queryKey: ["/api/exam-attempts/user"],
  });

  const { lacks } = useStudentFeatures();
  const withoutExams = (courses as any[]).filter((c) => lacks(c.id, "exams"));
  const allWithout = withoutExams.length > 0 && withoutExams.length === (courses as any[]).length;

  const getCourseName = (courseId: number) => {
    const course = (courses as any[]).find((c) => c.id === courseId);
    return course ? course.title : "Unknown Course";
  };

  const getExamState = (exam: any): ExamState => {
    const attempted = hasCompletedAttempt(examAttempts as any[], exam.id);
    const started = openAttempt(examAttempts as any[], exam.id);
    const inProgress = !!started && !started.timeUp;
    const phase = examPhase(exam, now);
    const closed = exam.acceptingResponses === false || (phase === "over" && !inProgress);

    if (attempted) {
      return { status: "attempted", label: "Attempted", tone: "muted", canStart: false, buttonLabel: "Attempted" };
    }
    if (closed) {
      return { status: "closed", label: "Closed", tone: "rose", canStart: false, buttonLabel: "Unavailable" };
    }
    if (phase === "soon") {
      return { status: "scheduled", label: "Scheduled", tone: "violet", canStart: false, buttonLabel: "Not open yet" };
    }
    if (inProgress) {
      return { status: "in_progress", label: "In progress", tone: "amber", canStart: true, buttonLabel: "Continue exam" };
    }
    return { status: "available", label: "Available", tone: "lime", canStart: true, buttonLabel: "Start exam" };
  };

  // Newest exams first
  const sortedExams = useMemo(
    () => [...(exams as any[])].sort((a, b) => Number(b.id || 0) - Number(a.id || 0)),
    [exams]
  );

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: 0, scheduled: 0, available: 0, in_progress: 0, attempted: 0, closed: 0 };
    for (const exam of sortedExams) {
      c.all++;
      c[getExamState(exam).status]++;
    }
    return c;
    // getExamState depends on examAttempts and the time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedExams, examAttempts, now]);

  const q = searchTerm.toLowerCase();
  const filteredExams = sortedExams.filter((exam) => {
    const matches =
      exam.title.toLowerCase().includes(q) || getCourseName(exam.courseId).toLowerCase().includes(q);
    if (!matches) return false;
    return statusFilter === "all" || getExamState(exam).status === statusFilter;
  });

  const { page, pageCount, total, pageItems, rangeStart, rangeEnd, setPage } = useClientPagination(
    filteredExams,
    9
  );

  const handleStartExam = (exam: any) => {
    const state = getExamState(exam);
    if (!state.canStart) {
      toast({
        title: state.buttonLabel === "Attempted" ? "Already attempted" : "Cannot start exam",
        description:
          state.buttonLabel === "Attempted"
            ? "You already submitted this exam. Only one attempt is allowed."
            : "This exam is not available at this time.",
        variant: "destructive",
      });
      return;
    }
    window.open(`/student/take-exam/${exam.id}`, "_blank", "noopener,noreferrer");
  };

  const startButton = (exam: any, state: ExamState, compact = false) => (
    <button
      type="button"
      className={cn("dsh-btn", state.canStart ? "lime" : "ghost", compact && "sm")}
      onClick={() => handleStartExam(exam)}
      disabled={!state.canStart}
    >
      {state.buttonLabel}
      {state.canStart ? <ExternalLink size={14} strokeWidth={2.4} aria-hidden /> : null}
    </button>
  );

  return (
    <DashboardLayout>
      <div className="dsh res">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              {isMobile && (
                <button type="button" className="rail-icon-btn" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
                  <Menu strokeWidth={2} />
                </button>
              )}
              <span className="k">Learning / Exams</span>
            </div>
            <h1 className="res-title">
              Upcoming exams
            </h1>
          </div>
          <div className="uex-tools">
            <label className="res-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search exams or courses..."
                aria-label="Search exams or courses"
              />
            </label>
            <div className="uex-toggle" role="group" aria-label="Layout">
              <button
                type="button"
                className={cn(view === "grid" && "on")}
                aria-pressed={view === "grid"}
                aria-label="Grid view"
                onClick={() => setView("grid")}
              >
                <LayoutGrid size={17} />
              </button>
              <button
                type="button"
                className={cn(view === "list" && "on")}
                aria-pressed={view === "list"}
                aria-label="List view"
                onClick={() => setView("list")}
              >
                <List size={17} />
              </button>
            </div>
          </div>
          <div className="res-tabs" role="group" aria-label="Filter exams by status">
            {FILTERS.filter((f) => f.id === "all" || f.id === statusFilter || counts[f.id] > 0).map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={statusFilter === f.id}
                className={cn("res-pill", statusFilter === f.id && "on")}
                onClick={() => {
                  setStatusFilter(f.id);
                  setPage(1);
                }}
              >
                {f.label}
                <span className="res-count">{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </header>

        {withoutExams.length > 0 && !(allWithout && sortedExams.length === 0) ? (
          <p className="plan-note">
            <Lock size={14} aria-hidden />
            Exams aren't in your plan for {withoutExams.map((c) => c.title).join(", ")}.
          </p>
        ) : null}

        {isLoadingExams ? (
          <div className="uex-grid">
            <DashSkeleton />
            <DashSkeleton />
            <DashSkeleton />
          </div>
        ) : filteredExams.length === 0 ? (
          <div className="lib-state res-state">
            <h2>
              {allWithout && sortedExams.length === 0 ? "Exams aren't in your plan" : "No exams found"}
            </h2>
            <p className="lib-state-sub">
              {searchTerm || statusFilter !== "all"
                ? "Try a different search or filter."
                : allWithout
                  ? <>Your lessons work as usual. <UpgradeHint feature="exams" /></>
                  : "There are no exams for your assigned courses yet."}
            </p>
          </div>
        ) : view === "grid" ? (
          <div className="uex-grid">
            {pageItems.map((exam: any) => {
              const state = getExamState(exam);
              const scoreLabel = attemptScoreLabel(exam, getCompletedAttempt(examAttempts as any[], exam.id));
              const isMcq = normalizeExamType(exam.examType) === "mcq";
              return (
                <article key={exam.id} className={cn("dsh-card uex-card", state.status)}>
                  <div className="uex-card-top">
                    <span className="uex-icon">
                      <FileText size={20} aria-hidden />
                    </span>
                    <span className={cn("res-chip", state.tone)}>{state.label}</span>
                  </div>
                  <h2>{exam.title}</h2>
                  <p className="uex-course">
                    <BookOpen size={14} aria-hidden />
                    {getCourseName(exam.courseId)}
                  </p>
                  {exam.description ? <p className="uex-desc">{exam.description}</p> : null}
                  <div className="res-chips">
                    {isMcq ? <span className="res-chip violet">MCQ · auto-graded</span> : <span className="res-chip muted">Written</span>}
                    {exam.duration != null && exam.duration !== "" ? (
                      <span className="res-chip muted">
                        <Clock size={11} aria-hidden />
                        {exam.duration} min
                      </span>
                    ) : null}
                    {scoreLabel ? <span className="res-chip lime">Score {scoreLabel}</span> : null}
                  </div>
                  {examWhen(exam, now) && state.status !== "attempted" ? (
                    <p className="uex-when">
                      <CalendarClock size={14} aria-hidden />
                      {examWhen(exam, now)}
                    </p>
                  ) : null}
                  <div className="uex-foot">
                    {state.status === "available" ? <span>Opens in a new tab · one attempt only</span> : null}
                    {startButton(exam, state)}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <article className="dsh-card uex-table">
            <div className="uex-row head" role="row">
              <span>Exam</span>
              <span>Course</span>
              <span>Status</span>
              <span className="r">Action</span>
            </div>
            {pageItems.map((exam: any) => {
              const state = getExamState(exam);
              return (
                <div key={exam.id} className="uex-row" role="row">
                  <div className="uex-exam">
                    <span className="uex-icon sm">
                      <FileText size={16} aria-hidden />
                    </span>
                    <div>
                      <strong>{exam.title}</strong>
                      <p>{(state.status !== "attempted" && examWhen(exam, now)) || exam.description || ""}</p>
                    </div>
                  </div>
                  <span className="uex-cell-course">
                    <BookOpen size={14} aria-hidden />
                    {getCourseName(exam.courseId)}
                  </span>
                  <span>
                    <span className={cn("res-chip", state.tone)}>{state.label}</span>
                  </span>
                  <span className="r">{startButton(exam, state, true)}</span>
                </div>
              );
            })}
          </article>
        )}

        {!isLoadingExams && total > 0 && pageCount > 1 ? (
          <nav className="uex-pager" aria-label="Pagination">
            <span>
              {rangeStart}–{rangeEnd} of {total}
            </span>
            <button type="button" className="dsh-btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={15} aria-hidden />
              Prev
            </button>
            <b>
              {page} / {pageCount}
            </b>
            <button type="button" className="dsh-btn ghost sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
              Next
              <ChevronRight size={15} aria-hidden />
            </button>
          </nav>
        ) : null}
      </div>
    </DashboardLayout>
  );
}
