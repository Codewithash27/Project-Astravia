import { useMemo, useState, type ReactNode } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useQuery } from "@tanstack/react-query";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { StatCard } from "@/components/dashboard/stat-card";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Download,
  HelpCircle,
  Layers,
  RefreshCw,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type ReportsPayload = {
  summary: {
    students: number;
    batches: number;
    courses: number;
    enrollments: number;
    avgProgress: number;
    examAttempts: number;
    examAttemptsInRange: number;
    activityEvents: number;
    exams: number;
  };
  activityByDay: { date: string; count: number }[];
  completionBuckets: { completed: number; inProgress: number; notStarted: number };
  batches: {
    id: number;
    name: string;
    batchCode: string;
    studentCount: number;
    courseCount: number;
    avgProgress: number;
    isActive: boolean;
  }[];
  batchDetail: null | {
    id: number;
    name: string;
    students: { id: number; name: string; avgProgress: number }[];
    courses: { id: number; title: string; avgProgress: number }[];
  };
  courses: {
    id: number;
    title: string;
    enrolled: number;
    avgProgress: number;
    completed: number;
    inProgress: number;
    notStarted: number;
  }[];
  exams: {
    id: number;
    title: string;
    courseTitle: string;
    attempts: number;
    completed: number;
    reviewed: number;
    attemptsInRange: number;
  }[];
  students: {
    id: number;
    name: string;
    coursesEnrolled: number;
    avgProgress: number;
    examAttempts: number;
  }[];
  range: string;
};

const INK = {
  lime: "rgb(var(--c-accent))",
  violet: "rgb(var(--c-violet))",
  cyan: "rgb(var(--c-cyan))",
  amber: "rgb(var(--c-amber))",
  rose: "rgb(var(--c-rose))",
  slate: "rgb(var(--c-faint))",
  muted: "rgb(var(--c-dim))",
  text: "rgb(var(--c-ink))",
  grid: "rgb(var(--c-veil) / 0.07)",
};

const tooltipStyle = {
  contentStyle: {
    background: "rgb(var(--c-field))",
    border: "1px solid rgb(var(--c-veil) / 0.09)",
    borderRadius: 14,
    color: "rgb(var(--c-ink))",
    fontSize: 12,
  },
  itemStyle: { color: "rgb(var(--c-ink))" },
  labelStyle: { color: INK.muted },
  cursor: { fill: "rgb(var(--c-veil) / 0.04)" },
};

const axisTick = { fontSize: 12, fill: INK.muted };
const legendStyle = { fontSize: 12, color: INK.muted, paddingTop: 8 };

const TABS = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "batches", label: "Batches", icon: Layers },
  { id: "courses", label: "Courses", icon: BookOpen },
  { id: "exams", label: "Exams", icon: ClipboardList },
  { id: "students", label: "Students", icon: Users },
  { id: "mcq", label: "MCQ", icon: HelpCircle },
] as const;

const RANGES = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
];

function EmptyChart({ message }: { message: string }) {
  return <div className="rpt-empty">{message}</div>;
}

function ChartCard({
  title,
  accent,
  sub,
  className,
  children,
}: {
  title: string;
  accent: string;
  sub?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <article className={cn("dsh-card rpt-card", className)}>
      <div className="rpt-card-head">
        <h2>
          {title} {accent}
        </h2>
        {sub ? <p>{sub}</p> : null}
      </div>
      {children}
    </article>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return (
    <div className={cn("rpt-mini", tone)}>
      <span className="k">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Meter({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className="rpt-track" aria-hidden>
      <i style={{ width: `${v}%` }} />
    </span>
  );
}

type QuizReport = {
  attempts: number;
  students: number;
  average: number | null;
  spread: number[];
  quizzes: {
    id: number;
    title: string;
    courseTitle: string;
    students: number;
    attempts: number;
    average: number | null;
    firstTry: number | null;
    bestTry: number | null;
  }[];
};

const SCORE_BANDS = [
  { name: "0–49%", color: INK.rose },
  { name: "50–69%", color: INK.amber },
  { name: "70–89%", color: INK.violet },
  { name: "90–100%", color: INK.lime },
];

function QuizReportTab() {
  const { data, isLoading, isError } = useQuery<QuizReport>({ queryKey: ["/api/admin/quiz-report"] });

  if (isLoading) return <DashSkeleton tall />;
  if (isError || !data) {
    return (
      <div className="lib-state res-state">
        <h2>Could not load quiz scores</h2>
        <p className="lib-state-sub">Use the refresh button at the top to try again.</p>
      </div>
    );
  }
  if (data.quizzes.length === 0) {
    return (
      <div className="lib-state res-state">
        <h2>No quizzes yet</h2>
        <p className="lib-state-sub">Add a quiz lesson to a course. Scores show here once students take it.</p>
      </div>
    );
  }

  const spread = SCORE_BANDS.map((band, i) => ({ ...band, attempts: data.spread[i] }));
  const tries = data.quizzes
    .filter((q) => q.attempts > 0)
    .slice(0, 8)
    .map((q, i) => ({ name: `${i + 1}. ${q.title.length > 18 ? `${q.title.slice(0, 16)}…` : q.title}`, firstTry: q.firstTry, bestTry: q.bestTry }));

  return (
    <>
      <div className="rpt-minis">
        <MiniStat label="Average score" value={data.average === null ? "None" : `${data.average}%`} tone="lime" />
        <MiniStat label="Attempts" value={data.attempts} tone="violet" />
        <MiniStat label="Students who took one" value={data.students} tone="cyan" />
      </div>

      {data.attempts > 0 ? (
        <div className="rpt-grid">
          <ChartCard title="Score" accent="spread" sub="How many attempts landed in each range.">
            <div className="res-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={spread}>
                  <CartesianGrid stroke={INK.grid} vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} width={32} tick={axisTick} axisLine={false} tickLine={false} />
                  <Tooltip {...tooltipStyle} />
                  <Bar dataKey="attempts" name="Attempts" radius={[8, 8, 0, 0]} maxBarSize={48}>
                    {spread.map((band) => (
                      <Cell key={band.name} fill={band.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="First try" accent="vs best try" sub="Shows whether retaking a quiz helps.">
            <div className="res-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tries}>
                  <CartesianGrid stroke={INK.grid} vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} width={36} tick={axisTick} axisLine={false} tickLine={false} />
                  <Tooltip {...tooltipStyle} />
                  <Legend wrapperStyle={legendStyle} />
                  <Bar dataKey="firstTry" name="First try %" fill={INK.slate} radius={[8, 8, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="bestTry" name="Best try %" fill={INK.lime} radius={[8, 8, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      ) : null}

      <ChartCard title="Quiz" accent="breakdown" sub="Average score over all attempts.">
        <ul className="rpt-list">
          {data.quizzes.map((q, i) => (
            <li key={q.id}>
              <span className={cn("bat-avatar", `t${i % 4}`)}>{i + 1}</span>
              <div className="rpt-list-copy">
                <strong>{q.title}</strong>
                <small>
                  {q.courseTitle} · {q.students} {q.students === 1 ? "student" : "students"} · {q.attempts}{" "}
                  {q.attempts === 1 ? "attempt" : "attempts"}
                </small>
              </div>
              <div className="rpt-list-meter">
                <b>{q.average === null ? "Not taken" : `${q.average}%`}</b>
                <Meter value={q.average ?? 0} />
              </div>
            </li>
          ))}
        </ul>
      </ChartCard>
    </>
  );
}

export default function AdminReports() {
  const [activeTab, setActiveTab] = useState("overview");
  const [dateRange, setDateRange] = useState("7d");
  const [selectedBatchId, setSelectedBatchId] = useState<string>("all");
  const { toast } = useToast();

  const batchQuery =
    selectedBatchId !== "all" ? `&batchId=${selectedBatchId}` : "";

  const {
    data,
    isLoading,
    isFetching,
    refetch,
  } = useQuery<ReportsPayload>({
    queryKey: [`/api/admin/reports?range=${dateRange}${batchQuery}`],
  });

  const summary = data?.summary;
  const activityByDay = data?.activityByDay || [];
  const batches = data?.batches || [];
  const courses = data?.courses || [];
  const exams = data?.exams || [];
  const students = data?.students || [];
  const batchDetail = data?.batchDetail;

  const completionPie = useMemo(() => {
    const buckets = data?.completionBuckets;
    if (!buckets) return [];
    return [
      { name: "Completed", value: buckets.completed, color: INK.lime },
      { name: "In Progress", value: buckets.inProgress, color: INK.amber },
      { name: "Not Started", value: buckets.notStarted, color: INK.slate },
    ].filter((d) => d.value > 0);
  }, [data?.completionBuckets]);

  const courseCompare = useMemo(
    () =>
      courses.slice(0, 8).map((c) => ({
        name: c.title.length > 18 ? `${c.title.slice(0, 16)}…` : c.title,
        fullName: c.title,
        enrolled: c.enrolled,
        avgProgress: c.avgProgress,
      })),
    [courses]
  );

  const examCompare = useMemo(
    () =>
      exams.slice(0, 8).map((e) => ({
        name: e.title.length > 16 ? `${e.title.slice(0, 14)}…` : e.title,
        fullName: e.title,
        attempts: e.attempts,
        completed: e.completed,
        reviewed: e.reviewed,
      })),
    [exams]
  );

  const batchBars = useMemo(
    () =>
      batches.map((b) => ({
        name: b.name.length > 14 ? `${b.name.slice(0, 12)}…` : b.name,
        fullName: b.name,
        students: b.studentCount,
        avgProgress: b.avgProgress,
        courses: b.courseCount,
      })),
    [batches]
  );

  const studentProgressBars = useMemo(
    () =>
      students.slice(0, 10).map((s) => ({
        name: s.name.length > 16 ? `${s.name.slice(0, 14)}…` : s.name,
        fullName: s.name,
        avgProgress: s.avgProgress,
        examAttempts: s.examAttempts,
        coursesEnrolled: s.coursesEnrolled,
      })),
    [students]
  );

  const handleRefresh = async () => {
    await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ["/api/admin/quiz-report"] })]);
    toast({
      title: "Reports refreshed",
      description: "Analytics data has been updated.",
    });
  };

  const handleExport = () => {
    if (!data) return;
    const lines = [
      "Section,Name,Metric,Value",
      ...batches.map((b) => `Batch,${JSON.stringify(b.name)},Students,${b.studentCount}`),
      ...courses.map((c) => `Course,${JSON.stringify(c.title)},AvgProgress,${c.avgProgress}`),
      ...exams.map((e) => `Exam,${JSON.stringify(e.title)},Attempts,${e.attempts}`),
      ...students.map((s) => `Student,${JSON.stringify(s.name)},AvgProgress,${s.avgProgress}`),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lms-reports-${dateRange}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: "Report exported",
      description: "CSV download started.",
    });
  };

  return (
    <DashboardLayout>
      <div className="dsh res rpt">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">Insights / Reports</span>
            </div>
            <h1 className="res-title">
              Reports &amp; analytics
            </h1>
          </div>
          <div className="uex-tools">
            <div className="rpt-seg" role="group" aria-label="Date range">
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={dateRange === r.id}
                  className={cn(dateRange === r.id && "on")}
                  onClick={() => setDateRange(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <HeaderIconButton
              label="Refresh"
              tone="ghost"
              icon={<RefreshCw className={cn(isFetching && "animate-spin")} aria-hidden />}
              onClick={handleRefresh}
              disabled={isFetching}
            />
            <HeaderIconButton
              label="Export CSV"
              icon={<Download strokeWidth={2.4} aria-hidden />}
              onClick={handleExport}
              disabled={!data}
            />
          </div>
        </header>

        {isLoading ? (
          <div className="res-list">
            <DashSkeleton tall />
            <DashSkeleton />
          </div>
        ) : (
          <>
            <div className="res-kpis">
              <StatCard label="Students" value={summary?.students ?? 0} hint="Active learners" tone="violet" />
              <StatCard label="Batches" value={summary?.batches ?? 0} hint="Running groups" tone="cyan" />
              <StatCard label="Enrollments" value={summary?.enrollments ?? 0} hint="Course seats taken" tone="amber" />
              <StatCard label="Avg progress" value={`${summary?.avgProgress ?? 0}%`} hint="Across all enrollments" tone="lime" />
            </div>

            <div className="res-tabs rpt-tabs" role="tablist" aria-label="Report sections">
              {TABS.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    className={cn("res-pill", activeTab === t.id && "on")}
                    onClick={() => setActiveTab(t.id)}
                  >
                    <Icon size={15} aria-hidden />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Overview */}
            {activeTab === "overview" && (
              <>
                <div className="rpt-grid wide">
                  <ChartCard title="Platform" accent="activity" sub="Daily events in the selected range (logins, lessons, exams).">
                    <div className="res-chart">
                      {activityByDay.some((d) => d.count > 0) ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={activityByDay}>
                            <defs>
                              <linearGradient id="rptActivity" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={INK.lime} stopOpacity={0.35} />
                                <stop offset="95%" stopColor={INK.lime} stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid stroke={INK.grid} vertical={false} />
                            <XAxis dataKey="date" tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                            <Tooltip {...tooltipStyle} cursor={{ stroke: INK.grid }} />
                            <Area type="monotone" dataKey="count" name="Events" stroke={INK.lime} fill="url(#rptActivity)" strokeWidth={2} />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyChart message="No activity in this date range yet." />
                      )}
                    </div>
                  </ChartCard>

                  <ChartCard title="Course" accent="completion" sub="Enrollment progress across all courses.">
                    <CompletionPie data={completionPie} />
                  </ChartCard>
                </div>

                <div className="rpt-minis">
                  <MiniStat label="Courses" value={summary?.courses ?? 0} tone="violet" />
                  <MiniStat label="Exams" value={summary?.exams ?? 0} tone="cyan" />
                  <MiniStat label="Exam attempts" value={summary?.examAttempts ?? 0} tone="amber" />
                </div>
              </>
            )}

            {/* Batches */}
            {activeTab === "batches" && (
              <>
                <div className="rpt-filter">
                  <p>Compare batch size and progress. Pick a batch for student detail.</p>
                  <div className="rpt-chips" role="group" aria-label="Select batch">
                    <button
                      type="button"
                      aria-pressed={selectedBatchId === "all"}
                      className={cn(selectedBatchId === "all" && "on")}
                      onClick={() => setSelectedBatchId("all")}
                    >
                      All batches
                    </button>
                    {batches.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={selectedBatchId === String(b.id)}
                        className={cn(selectedBatchId === String(b.id) && "on")}
                        onClick={() => setSelectedBatchId(String(b.id))}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="res-grid">
                  <ChartCard title="Students per" accent="batch">
                    <div className="res-chart">
                      {batchBars.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={batchBars}>
                            <CartesianGrid stroke={INK.grid} vertical={false} />
                            <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                            <Tooltip
                              {...tooltipStyle}
                              formatter={(value: number, _name, item) => [value, item?.payload?.fullName || "Students"]}
                            />
                            <Bar dataKey="students" name="Students" fill={INK.violet} radius={[8, 8, 0, 0]} maxBarSize={56} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyChart message="No batches yet. Create a batch to see charts." />
                      )}
                    </div>
                  </ChartCard>

                  <ChartCard title="Batch avg" accent="progress">
                    <div className="res-chart">
                      {batchBars.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={batchBars}>
                            <CartesianGrid stroke={INK.grid} vertical={false} />
                            <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} />
                            <Tooltip {...tooltipStyle} />
                            <Bar dataKey="avgProgress" name="Avg progress %" fill={INK.lime} radius={[8, 8, 0, 0]} maxBarSize={56} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyChart message="No batch progress to compare yet." />
                      )}
                    </div>
                  </ChartCard>
                </div>

                {selectedBatchId !== "all" && batchDetail ? (
                  <div className="res-grid">
                    <ChartCard title={batchDetail.name} accent="students" sub="Average progress on this batch's courses.">
                      {batchDetail.students.length === 0 ? (
                        <EmptyChart message="No students enrolled in this batch." />
                      ) : (
                        <ul className="rpt-meters">
                          {batchDetail.students.map((s) => (
                            <li key={s.id}>
                              <span>{s.name}</span>
                              <b>{s.avgProgress}%</b>
                              <Meter value={s.avgProgress} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </ChartCard>

                    <ChartCard title={batchDetail.name} accent="courses" sub="Average progress of batch members per course.">
                      <div className="res-chart">
                        {batchDetail.courses.length > 0 ? (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={batchDetail.courses} layout="vertical" margin={{ left: 12 }}>
                              <CartesianGrid stroke={INK.grid} horizontal={false} />
                              <XAxis type="number" domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} />
                              <YAxis type="category" dataKey="title" width={120} tick={{ fontSize: 12, fill: INK.text }} axisLine={false} tickLine={false} />
                              <Tooltip {...tooltipStyle} />
                              <Bar dataKey="avgProgress" name="Avg %" fill={INK.amber} radius={[0, 8, 8, 0]} maxBarSize={28} />
                            </BarChart>
                          </ResponsiveContainer>
                        ) : (
                          <EmptyChart message="This batch has no linked courses." />
                        )}
                      </div>
                    </ChartCard>
                  </div>
                ) : selectedBatchId !== "all" ? (
                  <EmptyChart message="Loading batch detail…" />
                ) : (
                  <ChartCard title="Batch" accent="directory" sub="Quick snapshot of all batches.">
                    {batches.length === 0 ? (
                      <EmptyChart message="No batches found." />
                    ) : (
                      <ul className="rpt-list">
                        {batches.map((b, i) => (
                          <li key={b.id}>
                            <span className={cn("bat-avatar", `t${i % 4}`)}>
                              {b.name
                                .split(/\s+/)
                                .map((w) => w[0])
                                .join("")
                                .slice(0, 2)
                                .toUpperCase()}
                            </span>
                            <div className="rpt-list-copy">
                              <strong>{b.name}</strong>
                              <small>
                                {b.batchCode} · {b.studentCount} students · {b.courseCount} courses
                              </small>
                            </div>
                            <div className="rpt-list-meter">
                              <b>{b.avgProgress}%</b>
                              <Meter value={b.avgProgress} />
                            </div>
                            <span className={cn("res-chip", b.isActive ? "lime" : "muted")}>
                              {b.isActive ? "Active" : "Inactive"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </ChartCard>
                )}
              </>
            )}

            {/* Courses */}
            {activeTab === "courses" && (
              <>
                <div className="rpt-grid wide">
                  <ChartCard title="Course" accent="comparison" sub="Enrolled students vs average progress %.">
                    <div className="res-chart tall">
                      {courseCompare.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={courseCompare}>
                            <CartesianGrid stroke={INK.grid} vertical={false} />
                            <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis yAxisId="left" allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} />
                            <Tooltip {...tooltipStyle} />
                            <Legend wrapperStyle={legendStyle} />
                            <Bar yAxisId="left" dataKey="enrolled" name="Enrolled" fill={INK.violet} radius={[8, 8, 0, 0]} maxBarSize={40} />
                            <Bar yAxisId="right" dataKey="avgProgress" name="Avg progress %" fill={INK.lime} radius={[8, 8, 0, 0]} maxBarSize={40} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyChart message="No courses to compare yet." />
                      )}
                    </div>
                  </ChartCard>

                  <ChartCard title="Completion" accent="status" sub="How enrollments are progressing overall.">
                    <CompletionPie data={completionPie} />
                  </ChartCard>
                </div>

                <ChartCard title="Course" accent="breakdown">
                  {courses.length === 0 ? (
                    <EmptyChart message="No courses found." />
                  ) : (
                    <ul className="rpt-list">
                      {courses.map((c, i) => (
                        <li key={c.id}>
                          <span className={cn("bat-avatar", `t${i % 4}`)}>{i + 1}</span>
                          <div className="rpt-list-copy">
                            <strong>{c.title}</strong>
                            <small>
                              {c.enrolled} enrolled · {c.completed} completed · {c.inProgress} in progress · {c.notStarted} not started
                            </small>
                          </div>
                          <div className="rpt-list-meter">
                            <b>{c.avgProgress}%</b>
                            <Meter value={c.avgProgress} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </ChartCard>
              </>
            )}

            {/* Exams */}
            {activeTab === "exams" && (
              <>
                <ChartCard
                  title="Exam"
                  accent="comparison"
                  sub="Started vs submitted vs graded. Scores aren't stored yet, so this shows the attempt lifecycle."
                >
                  <div className="res-chart tall">
                    {examCompare.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={examCompare}>
                          <CartesianGrid stroke={INK.grid} vertical={false} />
                          <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                          <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                          <Tooltip {...tooltipStyle} />
                          <Legend wrapperStyle={legendStyle} />
                          <Bar dataKey="attempts" name="Started" fill={INK.slate} radius={[6, 6, 0, 0]} maxBarSize={36} />
                          <Bar dataKey="completed" name="Submitted" fill={INK.cyan} radius={[6, 6, 0, 0]} maxBarSize={36} />
                          <Bar dataKey="reviewed" name="Graded" fill={INK.lime} radius={[6, 6, 0, 0]} maxBarSize={36} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <EmptyChart message="No exams yet." />
                    )}
                  </div>
                </ChartCard>

                <div className="rpt-minis">
                  <MiniStat label="Total attempts" value={summary?.examAttempts ?? 0} tone="violet" />
                  <MiniStat label={`Attempts (${dateRange})`} value={summary?.examAttemptsInRange ?? 0} tone="lime" />
                  <MiniStat label="Exams" value={summary?.exams ?? 0} tone="cyan" />
                </div>
              </>
            )}

            {/* Students */}
            {activeTab === "students" && (
              <>
                <div className="res-grid">
                  <ChartCard title="Top students by" accent="progress" sub="Average course progress across enrollments.">
                    <div className="res-chart tall">
                      {studentProgressBars.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={studentProgressBars} layout="vertical" margin={{ left: 8 }}>
                            <CartesianGrid stroke={INK.grid} horizontal={false} />
                            <XAxis type="number" domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: INK.text }} axisLine={false} tickLine={false} />
                            <Tooltip {...tooltipStyle} />
                            <Bar dataKey="avgProgress" name="Avg progress %" fill={INK.lime} radius={[0, 8, 8, 0]} maxBarSize={22} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyChart message="No student progress data yet." />
                      )}
                    </div>
                  </ChartCard>

                  <ChartCard title="Exam attempt" accent="activity" sub="Exam attempts for each top student.">
                    <div className="res-chart tall">
                      {studentProgressBars.some((s) => s.examAttempts > 0) ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={studentProgressBars} layout="vertical" margin={{ left: 8 }}>
                            <CartesianGrid stroke={INK.grid} horizontal={false} />
                            <XAxis type="number" allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                            <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: INK.text }} axisLine={false} tickLine={false} />
                            <Tooltip {...tooltipStyle} />
                            <Bar dataKey="examAttempts" name="Exam attempts" fill={INK.amber} radius={[0, 8, 8, 0]} maxBarSize={22} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyChart message="No exam attempts from these students yet." />
                      )}
                    </div>
                  </ChartCard>
                </div>

                <ChartCard title="Student" accent="ranking">
                  {students.length === 0 ? (
                    <EmptyChart message="No students found." />
                  ) : (
                    <ul className="rpt-list">
                      {students.map((s, idx) => (
                        <li key={s.id}>
                          <span className={cn("rpt-rank", idx < 3 && `top${idx + 1}`)}>{idx + 1}</span>
                          <div className="rpt-list-copy">
                            <strong>{s.name}</strong>
                            <small>
                              {s.coursesEnrolled} courses · {s.examAttempts} exam attempts
                            </small>
                          </div>
                          <div className="rpt-list-meter">
                            <b>{s.avgProgress}%</b>
                            <Meter value={s.avgProgress} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </ChartCard>
              </>
            )}

            {activeTab === "mcq" && <QuizReportTab />}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

function CompletionPie({ data }: { data: { name: string; value: number; color: string }[] }) {
  if (data.length === 0) {
    return (
      <div className="res-chart">
        <EmptyChart message="No enrollment progress data yet." />
      </div>
    );
  }
  return (
    <div className="res-chart">
      <div className="res-pie">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none">
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip {...tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        <ul className="res-legend">
          {data.map((entry) => (
            <li key={entry.name}>
              <i style={{ background: entry.color }} />
              {entry.name}
              <b>{entry.value}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
