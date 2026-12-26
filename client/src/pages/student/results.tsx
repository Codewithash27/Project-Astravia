import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { CapsuleProgress } from "@/components/dashboard/CapsuleProgress";
import { DashSkeleton, EmptyNote } from "@/components/dashboard/DashboardShell";
import { FactLine } from "@/components/dashboard/fact-line";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Menu,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { getQuestionImageUrl, getCleanQuestionText } from "@/components/exams/exam-view";
import { normalizeExamType, parseMcqScoreFromFeedback } from "@/lib/exam-mcq";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSidebar } from "@/hooks/use-sidebar";
import {
  getAllQuizScores,
  getQuizScoresGrouped,
  type QuizScoreGroup,
  type QuizScoreRecord,
} from "@/lib/quiz-attempts";
import {
  PieChart,
  Pie,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

type Question = {
  id: number;
  text: string;
  order: number;
  examId: number;
  imageUrl?: string | null;
};

type ResultsTab = "mcq" | "exams" | "progress" | "analytics";

const INK = {
  lime: "#d4ff3f",
  violet: "#7c6cff",
  cyan: "#43d9e8",
  amber: "#ffb547",
  rose: "#ff8fa6",
  green: "#3ddc97",
  muted: "#a3a1b8",
  grid: "rgba(255,255,255,0.07)",
};

const tooltipStyle = {
  contentStyle: {
    background: "#13131e",
    border: "1px solid rgba(255,255,255,0.09)",
    borderRadius: 14,
    color: "#f3f2fa",
    fontSize: 12,
  },
  itemStyle: { color: "#f3f2fa" },
  labelStyle: { color: INK.muted },
  cursor: { fill: "rgba(255,255,255,0.04)" },
};

function scoreTone(percent: number): "good" | "mid" | "low" {
  if (percent >= 80) return "good";
  if (percent >= 60) return "mid";
  return "low";
}

function ScoreRing({ percent, size = 76 }: { percent: number; size?: number }) {
  const pct = Math.min(100, Math.max(0, percent));
  const r = 30;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(pct);
  const stroke = tone === "good" ? INK.lime : tone === "mid" ? INK.amber : INK.rose;

  return (
    <div className="res-ring" style={{ width: size, height: size }} role="img" aria-label={`Score ${pct}%`}>
      <svg viewBox="0 0 72 72" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="7" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
        />
      </svg>
      <strong style={{ fontSize: size * 0.27 }}>{pct}%</strong>
    </div>
  );
}

function Chip({ tone, children }: { tone: "lime" | "amber" | "rose" | "cyan" | "violet" | "muted"; children: React.ReactNode }) {
  return <span className={cn("res-chip", tone)}>{children}</span>;
}

export default function StudentResults() {
  const isMobile = useIsMobile();
  const { setMobileOpen } = useSidebar();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<ResultsTab>("mcq");
  const [selectedAttempt, setSelectedAttempt] = useState<any>(null);
  const [selectedMcq, setSelectedMcq] = useState<QuizScoreRecord | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [mcqScores, setMcqScores] = useState<QuizScoreRecord[]>([]);
  const [mcqGroups, setMcqGroups] = useState<QuizScoreGroup[]>([]);

  const refreshMcqScores = useCallback(() => {
    setMcqScores(getAllQuizScores());
    setMcqGroups(getQuizScoresGrouped());
  }, []);

  useEffect(() => {
    refreshMcqScores();
    const onFocus = () => refreshMcqScores();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === "lms-quiz-score-history") refreshMcqScores();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshMcqScores]);

  const { data: examAttempts = [], isLoading: isLoadingAttempts } = useQuery({
    queryKey: ["/api/exam-attempts/user"],
  });

  const { data: exams = [] } = useQuery({
    queryKey: ["/api/exams"],
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["/api/courses"],
  });

  const { data: enrollments = [], isLoading: isLoadingEnrollments } = useQuery({
    queryKey: ["/api/enrollments/user"],
  });

  const { data: questions } = useQuery({
    queryKey: [`/api/exams/${selectedAttempt?.examId}/questions`],
    queryFn: async () => {
      if (!selectedAttempt?.examId) return [];
      const response = await apiRequest("GET", `/api/exams/${selectedAttempt.examId}/questions`);
      return await response.json();
    },
    enabled: !!selectedAttempt?.examId,
  });

  const getExamById = (examId: number) => (exams as any[]).find((exam) => exam.id === examId);

  const getCourseById = (courseId: number) => (courses as any[]).find((course) => course.id === courseId);

  const formatDate = (dateString: string) => format(new Date(dateString), "MMM d, yyyy h:mm a");

  const getAttemptAnswers = (attempt: any): Record<string, string> => {
    let raw = attempt?.answers;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        return {};
      }
    }
    if (!raw || typeof raw !== "object") return {};
    return raw as Record<string, string>;
  };

  const examMcqPercent = (exam: any, attempt: any): number | null => {
    if (normalizeExamType(exam?.examType) !== "mcq" || !attempt?.completedAt) return null;
    if (attempt.score != null && attempt.maxScore > 0) {
      return Math.round((Number(attempt.score) / Number(attempt.maxScore)) * 100);
    }
    return parseMcqScoreFromFeedback(attempt.feedback)?.percent ?? null;
  };

  const filteredMcqGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return mcqGroups;
    return mcqGroups.filter(
      (g) => g.lessonTitle.toLowerCase().includes(q) || g.courseTitle.toLowerCase().includes(q)
    );
  }, [mcqGroups, searchTerm]);

  // Attempts whose exam the student can no longer open (course access ended) are not listed or counted.
  const visibleAttempts = (examAttempts as any[]).filter((attempt) => getExamById(attempt.examId));

  const filteredAttempts = visibleAttempts.filter((attempt) => {
    const exam = getExamById(attempt.examId);
    if (!exam) return false;
    const course = getCourseById(exam.courseId);
    const q = searchTerm.toLowerCase();
    return exam.title.toLowerCase().includes(q) || (course && course.title.toLowerCase().includes(q));
  });

  const sortedAttempts = [...filteredAttempts].sort(
    (a, b) =>
      new Date(b.completedAt || b.startedAt).getTime() - new Date(a.completedAt || a.startedAt).getTime()
  );

  const mcqAverage =
    mcqScores.length > 0 ? Math.round(mcqScores.reduce((acc, r) => acc + r.percent, 0) / mcqScores.length) : 0;
  const mcqBest = mcqScores.length > 0 ? Math.max(...mcqScores.map((r) => r.percent)) : 0;
  const uniqueMcqTests = new Set(mcqScores.map((r) => `${r.courseId}:${r.moduleId}:${r.lessonId}`)).size;

  const courseProgressData = (enrollments as any[]).map((enrollment) => {
    const course = getCourseById(enrollment.courseId);
    return {
      id: Number(enrollment.courseId),
      name: course?.title || `Course ${enrollment.courseId}`,
      progress: Math.round(Number(enrollment.progress) || 0),
    };
  });

  const filteredCourseProgress = courseProgressData.filter((c) =>
    c.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  const avgCourseProgress =
    courseProgressData.length > 0
      ? Math.round(courseProgressData.reduce((acc, c) => acc + c.progress, 0) / courseProgressData.length)
      : 0;
  const completedCourses = courseProgressData.filter((c) => c.progress >= 100).length;

  const scoreDistribution = [
    { name: "0–49%", value: 0, color: INK.rose },
    { name: "50–69%", value: 0, color: INK.amber },
    { name: "70–89%", value: 0, color: INK.violet },
    { name: "90–100%", value: 0, color: INK.lime },
  ];
  mcqScores.forEach((r) => {
    if (r.percent < 50) scoreDistribution[0].value++;
    else if (r.percent < 70) scoreDistribution[1].value++;
    else if (r.percent < 90) scoreDistribution[2].value++;
    else scoreDistribution[3].value++;
  });

  const progressData = [...mcqScores]
    .slice(0, 10)
    .reverse()
    .map((r) => ({
      name: r.lessonTitle.substring(0, 14),
      score: r.percent,
      date: format(new Date(r.completedAt), "MMM d"),
    }));

  const openExamDetail = (attempt: any) => {
    setSelectedMcq(null);
    setSelectedAttempt(attempt);
    setIsDetailOpen(true);
  };

  const openMcqDetail = (record: QuizScoreRecord) => {
    setSelectedAttempt(null);
    setSelectedMcq(record);
    setIsDetailOpen(true);
  };

  const tabs: { id: ResultsTab; label: string; count?: number }[] = [
    { id: "mcq", label: "MCQ scores", count: mcqGroups.length },
    { id: "exams", label: "Written exams", count: visibleAttempts.length },
    { id: "progress", label: "Course progress", count: courseProgressData.length },
    { id: "analytics", label: "Analytics" },
  ];

  return (
    <DashboardLayout>
      <div className="dsh res">
        <header className="res-head">
          <div>
            <div className="res-crumb">
              {isMobile && (
                <button
                  type="button"
                  className="rail-icon-btn"
                  aria-label="Open menu"
                  onClick={() => setMobileOpen(true)}
                >
                  <Menu strokeWidth={2} />
                </button>
              )}
              <span className="k">Learning / Results</span>
            </div>
            <h1 className="res-title">
              Results &amp; progress
            </h1>
          </div>
          {mcqGroups.length + (examAttempts as any[]).length + courseProgressData.length > 1 ? (
            <label className="res-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search tests or courses..."
                aria-label="Search tests or courses"
              />
            </label>
          ) : null}
        </header>

        <FactLine
          items={[
            mcqScores.length ? [`${mcqAverage}%`, "average MCQ score"] : null,
            mcqScores.length ? [`${mcqBest}%`, "best score"] : null,
            [mcqScores.length, `${mcqScores.length === 1 ? "attempt" : "attempts"} on ${uniqueMcqTests} ${uniqueMcqTests === 1 ? "test" : "tests"}`],
            [`${completedCourses} of ${(enrollments as any[]).length}`, "courses completed"],
          ]}
        />

        <div className="res-tabs" role="tablist" aria-label="Results sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={cn("res-pill", activeTab === tab.id && "on")}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              {tab.count != null ? <span className="res-count">{tab.count}</span> : null}
            </button>
          ))}
        </div>

        {/* ——— MCQ Scores ——— */}
        {activeTab === "mcq" &&
          (filteredMcqGroups.length === 0 ? (
            <div className="lib-state res-state">
              <h2>
                {mcqGroups.length === 0 ? (
                  <>
                    No MCQ scores yet
                  </>
                ) : (
                  <>
                    No tests match
                  </>
                )}
              </h2>
              <p className="lib-state-sub">
                {mcqGroups.length === 0
                  ? "Complete a quiz from one of your courses. Every attempt's score will appear here."
                  : "Try another search."}
              </p>
              {mcqGroups.length === 0 ? (
                <Link href="/student/my-courses" className="dsh-btn lime">
                  Go to my courses
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="res-list">
              {filteredMcqGroups.map((group) => (
                <article key={group.key} className="dsh-card res-group">
                  <div className="res-group-head">
                    <ScoreRing percent={group.latest.percent} />
                    <div className="res-group-copy">
                      <h2>{group.lessonTitle}</h2>
                      <p>{group.courseTitle}</p>
                      <div className="res-chips">
                        <Chip tone="muted">
                          {group.attempts.length} attempt{group.attempts.length === 1 ? "" : "s"}
                        </Chip>
                        <Chip tone="cyan">Best {group.bestPercent}%</Chip>
                        <Chip tone="lime">Latest {group.latest.percent}%</Chip>
                      </div>
                    </div>
                    <Link
                      href={`/student/quiz/${group.courseId}/${group.moduleId}/${group.lessonId}`}
                      className="dsh-btn lime"
                    >
                      <RotateCcw size={15} strokeWidth={2.4} aria-hidden />
                      Retake
                    </Link>
                  </div>

                  <p className="k res-sub">Attempt history</p>
                  <ul className="res-attempts">
                    {[...group.attempts].reverse().map((record) => {
                      const tone = scoreTone(record.percent);
                      return (
                        <li key={record.id}>
                          <span className={cn("res-score", tone)}>{record.percent}%</span>
                          <div className="res-attempt-copy">
                            <strong>
                              Attempt {record.attemptNumber}
                              {record.id === group.latest.id ? <Chip tone="lime">Latest</Chip> : null}
                            </strong>
                            <p>
                              {record.score}/{record.total} correct
                              <span>
                                <Calendar size={12} aria-hidden />
                                {formatDate(record.completedAt)}
                              </span>
                            </p>
                          </div>
                          <button type="button" className="dsh-btn ghost sm" onClick={() => openMcqDetail(record)}>
                            <Eye size={14} aria-hidden />
                            Details
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              ))}
            </div>
          ))}

        {/* ——— Written Exams ——— */}
        {activeTab === "exams" &&
          (isLoadingAttempts ? (
            <div className="res-list">
              <DashSkeleton />
              <DashSkeleton />
            </div>
          ) : sortedAttempts.length === 0 ? (
            <div className="lib-state res-state">
              <h2>
                No written exams yet
              </h2>
              <p className="lib-state-sub">
                {visibleAttempts.length === 0
                  ? "Submitted exams will appear here after review."
                  : "No exams match your search."}
              </p>
              {visibleAttempts.length === 0 ? (
                <Link href="/student/upcoming-exams" className="dsh-btn ghost">
                  See upcoming exams
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="res-list">
              {sortedAttempts.map((attempt: any) => {
                const exam = getExamById(attempt.examId);
                if (!exam) return null;
                const course = getCourseById(exam.courseId);
                const isCompleted = !!attempt.completedAt;
                const isMcqExam = normalizeExamType(exam.examType) === "mcq";
                const mcqPercent = examMcqPercent(exam, attempt);
                const isAutoGradedMcq = isMcqExam && isCompleted && mcqPercent != null;
                const isGraded = isAutoGradedMcq || (!!attempt.reviewedAt && !!attempt.feedback);

                return (
                  <article key={attempt.id} className="dsh-card res-exam">
                    <div className="res-exam-copy">
                      <div className="res-chips">
                        {isAutoGradedMcq ? (
                          <Chip tone="lime">MCQ · {mcqPercent}%</Chip>
                        ) : isGraded ? (
                          <Chip tone="lime">Graded</Chip>
                        ) : isCompleted ? (
                          <Chip tone="amber">Pending review</Chip>
                        ) : (
                          <Chip tone="cyan">In progress</Chip>
                        )}
                      </div>
                      <h2>{exam.title}</h2>
                      <p className="res-muted">{course?.title || "Unknown course"}</p>
                      <div className="res-meta">
                        {exam.duration != null && exam.duration !== "" && (
                          <span>
                            <Clock size={14} aria-hidden />
                            {exam.duration} min
                          </span>
                        )}
                        <span>
                          <Calendar size={14} aria-hidden />
                          {isCompleted
                            ? `Submitted ${formatDate(attempt.completedAt)}`
                            : `Started ${formatDate(attempt.startedAt)}`}
                        </span>
                        {isAutoGradedMcq && attempt.score != null && attempt.maxScore != null ? (
                          <span className="ok">
                            <CheckCircle2 size={14} aria-hidden />
                            {attempt.score} / {attempt.maxScore} correct
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {isAutoGradedMcq ? <ScoreRing percent={mcqPercent!} size={68} /> : null}
                    <button
                      type="button"
                      className="dsh-btn ghost"
                      disabled={!isCompleted}
                      onClick={() => openExamDetail(attempt)}
                    >
                      <Eye size={15} aria-hidden />
                      View details
                    </button>
                  </article>
                );
              })}
            </div>
          ))}

        {/* ——— Course progress ——— */}
        {activeTab === "progress" &&
          (isLoadingEnrollments ? (
            <DashSkeleton />
          ) : courseProgressData.length === 0 ? (
            <div className="lib-state res-state">
              <h2>
                No courses enrolled
              </h2>
              <p className="lib-state-sub">Courses assigned to you will show their progress here.</p>
            </div>
          ) : (
            <article className="dsh-card">
              <div className="dsh-card-head">
                <h2>
                  Course progress
                </h2>
                <span className="res-muted">
                  Average {avgCourseProgress}% · {completedCourses} of {courseProgressData.length} completed
                </span>
              </div>
              {filteredCourseProgress.length === 0 ? (
                <EmptyNote>No courses match your search.</EmptyNote>
              ) : (
                <CapsuleProgress
                  rows={filteredCourseProgress.map((c) => ({ id: c.id, name: c.name, percentage: c.progress }))}
                  average={avgCourseProgress}
                />
              )}
            </article>
          ))}

        {/* ——— Analytics ——— */}
        {activeTab === "analytics" && (
          <>
            <div className="res-grid">
              <article className="dsh-card">
                <div className="dsh-card-head">
                  <h2>
                    Score distribution
                  </h2>
                </div>
                <div className="res-chart">
                  {mcqScores.length > 0 ? (
                    <div className="res-pie">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={scoreDistribution}
                            cx="50%"
                            cy="50%"
                            innerRadius={58}
                            outerRadius={92}
                            paddingAngle={2}
                            stroke="none"
                            dataKey="value"
                          >
                            {scoreDistribution.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip {...tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                      <ul className="res-legend">
                        {scoreDistribution.map((entry) => (
                          <li key={entry.name}>
                            <i style={{ background: entry.color }} />
                            {entry.name}
                            <b>{entry.value}</b>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <EmptyNote>Complete MCQ tests to see your distribution.</EmptyNote>
                  )}
                </div>
              </article>

              <article className="dsh-card">
                <div className="dsh-card-head">
                  <h2>
                    Recent MCQ scores
                  </h2>
                </div>
                <div className="res-chart">
                  {progressData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={progressData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                        <CartesianGrid stroke={INK.grid} vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 12, fill: INK.muted }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: INK.muted }} axisLine={false} tickLine={false} />
                        <Tooltip {...tooltipStyle} cursor={{ stroke: INK.grid }} />
                        <Line
                          type="monotone"
                          dataKey="score"
                          name="Score (%)"
                          stroke={INK.lime}
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: INK.lime, strokeWidth: 0 }}
                          activeDot={{ r: 6 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <EmptyNote>No MCQ history yet.</EmptyNote>
                  )}
                </div>
              </article>
            </div>

            <article className="dsh-card">
              <div className="dsh-card-head">
                <h2>
                  Course overview
                </h2>
              </div>
              <div className="res-chart">
                {courseProgressData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={courseProgressData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid stroke={INK.grid} horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12, fill: INK.muted }} axisLine={false} tickLine={false} />
                      <YAxis
                        dataKey="name"
                        type="category"
                        width={150}
                        tick={{ fontSize: 12, fill: "#f3f2fa" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip {...tooltipStyle} />
                      <Bar dataKey="progress" name="Completion (%)" fill={INK.violet} radius={[0, 99, 99, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyNote>No course data available yet.</EmptyNote>
                )}
              </div>
            </article>
          </>
        )}
      </div>

      {/* Detail dialog */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="res-dlg max-h-[90vh] max-w-lg gap-0 overflow-y-auto rounded-[28px] border border-white/[0.09] bg-[#0f0f18] p-0 font-[Manrope,system-ui,sans-serif] text-[#F3F2FA] shadow-[0_28px_80px_rgba(0,0,0,0.55)] [&>button.absolute]:hidden">
          <button type="button" className="res-dlg-x" aria-label="Close" onClick={() => setIsDetailOpen(false)}>
            <X size={16} aria-hidden />
          </button>
          {selectedMcq ? (
            <div className="res-dlg-body">
              <DialogHeader className="space-y-1 text-left">
                <p className="k">MCQ attempt {selectedMcq.attemptNumber}</p>
                <DialogTitle className="res-dlg-title">{selectedMcq.lessonTitle}</DialogTitle>
                <DialogDescription className="res-muted">{selectedMcq.courseTitle}</DialogDescription>
              </DialogHeader>
              <div className="res-dlg-score">
                <ScoreRing percent={selectedMcq.percent} size={128} />
                <p className="res-muted">
                  {selectedMcq.score} of {selectedMcq.total} questions correct
                </p>
              </div>
              <dl className="res-facts">
                <div>
                  <dt>Submitted</dt>
                  <dd>{formatDate(selectedMcq.completedAt)}</dd>
                </div>
                <div>
                  <dt>Score</dt>
                  <dd>{selectedMcq.percent}%</dd>
                </div>
              </dl>
              <div className="res-dlg-actions">
                <button type="button" className="dsh-btn ghost" onClick={() => setIsDetailOpen(false)}>
                  Close
                </button>
                <Link
                  href={`/student/quiz/${selectedMcq.courseId}/${selectedMcq.moduleId}/${selectedMcq.lessonId}`}
                  className="dsh-btn lime"
                >
                  <RotateCcw size={15} strokeWidth={2.4} aria-hidden />
                  Retake test
                </Link>
              </div>
            </div>
          ) : selectedAttempt ? (
            <div className="res-dlg-body">
              <DialogHeader className="space-y-1 text-left">
                <p className="k">Exam attempt</p>
                <DialogTitle className="res-dlg-title">
                  {getExamById(selectedAttempt.examId)?.title || "Exam"}
                </DialogTitle>
                <DialogDescription className="res-muted">
                  {selectedAttempt.completedAt
                    ? `Submitted on ${format(new Date(selectedAttempt.completedAt), "MMM d, yyyy h:mm a")}`
                    : "Not completed"}
                </DialogDescription>
              </DialogHeader>

              {(() => {
                const detailExam = getExamById(selectedAttempt.examId);
                const pct = detailExam ? examMcqPercent(detailExam, selectedAttempt) : null;
                return (
                  <div className="res-chips">
                    {pct != null ? (
                      <>
                        <Chip tone="lime">
                          <CheckCircle2 size={12} aria-hidden />
                          Auto-graded MCQ · {pct}%
                        </Chip>
                        {selectedAttempt.score != null && selectedAttempt.maxScore != null ? (
                          <Chip tone="muted">
                            {selectedAttempt.score} / {selectedAttempt.maxScore} correct
                          </Chip>
                        ) : null}
                      </>
                    ) : selectedAttempt.reviewedAt && selectedAttempt.feedback ? (
                      <Chip tone="lime">
                        <CheckCircle2 size={12} aria-hidden />
                        Graded
                      </Chip>
                    ) : selectedAttempt.completedAt ? (
                      <Chip tone="amber">
                        <AlertCircle size={12} aria-hidden />
                        Pending review
                      </Chip>
                    ) : (
                      <Chip tone="cyan">
                        <Clock size={12} aria-hidden />
                        In progress
                      </Chip>
                    )}
                  </div>
                );
              })()}

              <div>
                <p className="k res-sub">Your answers</p>
                <div className="res-answers">
                  {questions?.map((question: Question, index: number) => {
                    const answers = getAttemptAnswers(selectedAttempt);
                    const imageUrl = getQuestionImageUrl(question);
                    return (
                      <div key={question.id} className="res-q">
                        <h4>Question {index + 1}</h4>
                        <p>{getCleanQuestionText(question.text)}</p>
                        {imageUrl && (
                          <div className="res-q-img">
                            <img src={imageUrl} alt={`Question ${index + 1} diagram`} />
                          </div>
                        )}
                        <div className="res-a">
                          <span>Your answer</span>
                          <p>
                            {answers[String(question.id)] ||
                              answers[question.id as unknown as string] ||
                              "No answer provided"}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedAttempt.feedback && (
                <div>
                  <p className="k res-sub">
                    {normalizeExamType(getExamById(selectedAttempt.examId)?.examType) === "mcq"
                      ? "Auto-grade summary"
                      : "Instructor feedback"}
                  </p>
                  <div className="res-note ok">
                    <p>{selectedAttempt.feedback}</p>
                  </div>
                </div>
              )}

              {selectedAttempt.completedAt &&
                !selectedAttempt.feedback &&
                normalizeExamType(getExamById(selectedAttempt.examId)?.examType) !== "mcq" && (
                  <div className="res-note warn">
                    <AlertCircle size={18} aria-hidden />
                    <p>Your exam is being reviewed. Feedback will be available soon.</p>
                  </div>
                )}

              <div className="res-dlg-actions">
                <button type="button" className="dsh-btn ghost" onClick={() => setIsDetailOpen(false)}>
                  Close
                </button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
