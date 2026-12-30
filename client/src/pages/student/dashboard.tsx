import { useEffect, useMemo, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { ExamBoard, sortExams, type Attempt, type Exam } from "@/components/dashboard/exam-board";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { RoadChart } from "@/components/dashboard/road-chart";
import { AstraCard, Card, ContinueCard, CourseStrip, PathCard, plural, QuizCard, StreakCard, type QuizScore } from "@/components/dashboard/student-cards";
import { useAuth } from "@/hooks/use-auth";
import { useNow } from "@/hooks/use-now";
import { useShop } from "@/hooks/use-shop";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { getFirstName, getTimeGreeting } from "@/lib/greeting";
import { apiRequest } from "@/lib/queryClient";
import { countedLessons, daysBetween, lessonForExam, road, weekStreak, type Lesson, type Module } from "@/lib/study-progress";
import { dayKey, fromKey, planDays, type PlanLesson } from "@shared/study-plan";

type Enrollment = { courseId: number; enrolledAt: string; completedAt: string | null; progress: number; course: { id: number; title: string; thumbnail: string | null } | null };
type Log = { activityType: string; resourceId: number; courseId: number | null; timestamp: string; lessonTitle: string | null };
type QuizAttempt = { lessonId: number; lessonTitle: string; percent: number; completedAt: string };
type StudyCourse = { id: number; locked: boolean; plan: { targetDate: string; days: number[] } | null };
type PracticeCourse = { id: number; locked: boolean; questions: { missed: boolean }[] };

const longDay = (key: string) => fromKey(key).toLocaleDateString("en-IN", { day: "numeric", month: "long" });
const weekday = (d: Date) => d.toLocaleDateString("en-IN", { weekday: "long" });

/** "Finished on Sunday" within a week, "Finished 4 Dec" before that. */
function finishedText(at: number, now: Date) {
  const d = new Date(at);
  const ago = daysBetween(d, now);
  if (ago <= 0) return "Finished today";
  if (ago === 1) return "Finished yesterday";
  return ago < 7 ? `Finished on ${weekday(d)}` : `Finished ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

export default function StudentDashboard() {
  const { user } = useAuth();
  const signedIn = { enabled: !!user };
  const enrollments = useQuery<Enrollment[]>({ queryKey: ["/api/enrollments/user"], ...signedIn });
  const exams = useQuery<Exam[]>({ queryKey: ["/api/exams"], ...signedIn });
  const attempts = useQuery<Attempt[]>({ queryKey: ["/api/exam-attempts/user"], ...signedIn });
  const logs = useQuery<Log[]>({ queryKey: ["/api/activity-logs/user"], ...signedIn });
  const quizzes = useQuery<QuizAttempt[]>({ queryKey: ["/api/quiz-attempts/user"], ...signedIn });
  const plans = useQuery<StudyCourse[]>({ queryKey: ["/api/study-plan"], ...signedIn });
  const practice = useQuery<PracticeCourse[]>({ queryKey: ["/api/practice"], ...signedIn });
  const { lacks } = useStudentFeatures();
  const { canAdd, data: shop } = useShop();
  const clock = useNow(60_000);
  const now = useMemo(() => new Date(clock), [clock]);

  useEffect(() => {
    if (!user) return;
    apiRequest("POST", "/api/activity-logs", { activityType: "dashboard_view", resourceId: 0, resourceType: "dashboard" }).catch(() => {});
  }, [user]);

  const lessonLogs = useMemo(() => (logs.data ?? []).filter((l) => l.activityType === "lesson_complete"), [logs.data]);

  // Most recently studied first; one just assigned counts from the day it was assigned
  const courses = useMemo(() => {
    const last = new Map<number, number>();
    for (const l of lessonLogs) if (l.courseId) last.set(l.courseId, Math.max(last.get(l.courseId) ?? 0, +new Date(l.timestamp)));
    return (enrollments.data ?? [])
      .filter((e) => e.course)
      .map((e) => ({
        id: Number(e.courseId),
        title: e.course!.title,
        cover: e.course!.thumbnail,
        progress: Math.round(Number(e.progress) || 0),
        done: !!e.completedAt || Number(e.progress) >= 100,
        start: +new Date(e.enrolledAt),
        last: last.get(Number(e.courseId)) ?? +new Date(e.enrolledAt),
      }))
      .sort((a, b) => Number(a.done) - Number(b.done) || b.last - a.last);
  }, [enrollments.data, lessonLogs]);

  const current = courses[0];
  const progress = useQuery<{ modules: Module[] }>({ queryKey: [`/api/course-progress/${current?.id}`], enabled: !!current });

  const greeting = `${getTimeGreeting(now.getHours()).text}, ${getFirstName(user?.firstName || user?.username || "there")}`;
  // The greeting stands in the first card; a page without cards has it on top.
  const page = (body: ReactNode, onTop = false) => (
    <DashboardLayout>
      <div className="hm">
        <header className="hm-top">
          <MobileMenuButton />
          {onTop && <h1>{greeting}</h1>}
        </header>
        {body}
      </div>
    </DashboardLayout>
  );

  const needed = [enrollments, exams, attempts, logs, quizzes, plans, practice, ...(current ? [progress] : [])];
  if (needed.some((q) => q.isError)) {
    return page(
      <Card className="hm-note">
        <h2>Your dashboard did not load</h2>
        <p>Check your connection and try again.</p>
        <button type="button" className="hm-btn" onClick={() => needed.forEach((q) => q.isError && q.refetch())}>Try again</button>
      </Card>,
      true,
    );
  }
  if (needed.some((q) => !q.data)) {
    return page(
      <div className="hm-grid" aria-busy="true" aria-label="Loading">
        {[[3, 2], [1, 4, 3], [4, 2, 2]].map((col, i) => (
          <div key={i} className="hm-col">{col.map((size, k) => <div key={k} className="hm-card hm-wait" style={{ flex: size }}>{i + k === 0 && <h1>{greeting}</h1>}</div>)}</div>
        ))}
      </div>,
    );
  }
  if (!current) {
    return page(
      <Card className="hm-note">
        <h2>No course yet</h2>
        <p>Your lessons, exams and progress show here once you have a course.</p>
        {shop?.courses.length ? <Link href="/student/shop" className="hm-btn">See courses</Link> : null}
      </Card>,
      true,
    );
  }

  // ---- The course they are on: next lesson, module, road to the end
  const modules = progress.data!.modules;
  const lessons = modules.flatMap((m) => m.lessons);
  const counted = countedLessons(modules);
  const next = counted.find((l) => !l.completed) ?? null;
  const finishedAt = new Map<number, number>();
  for (const l of lessonLogs) {
    const at = +new Date(l.timestamp);
    if (l.courseId === current.id) finishedAt.set(l.resourceId, Math.min(at, finishedAt.get(l.resourceId) ?? Infinity));
  }
  const lessonHref = (l: Lesson) => `/student/my-courses/${current.id}?module=${l.moduleId}&lesson=${l.id}`;
  const withLessons = modules.filter((m) => m.lessons.length);
  const activeModule = modules.find((m) => m.id === next?.moduleId) ?? withLessons[withLessons.length - 1];
  const plan = plans.data!.find((p) => p.id === current.id)?.plan ?? null;
  const { past, ahead } = road(counted, finishedAt, current.start, now, plan);
  const doneCount = counted.filter((l) => l.completed).length;
  const toGo = counted.length - doneCount;
  const hasCertificate = !lacks(current.id, "certificate");
  const today = dayKey(now);

  // ---- Days with study in them, and days an exam opens
  const studied = new Set([
    ...lessonLogs.map((l) => l.timestamp),
    ...quizzes.data!.map((q) => q.completedAt),
    ...attempts.data!.flatMap((a) => (a.completedAt ? [a.completedAt] : [])),
  ].map((t) => dayKey(new Date(t))));

  const ids = new Set(courses.map((c) => c.id));
  const board = sortExams(exams.data!.filter((e) => ids.has(e.courseId)), attempts.data!, clock);
  const examDays = new Set(board.soon.map((e) => dayKey(new Date(e.opensAt!))));
  const examsLocked = courses.every((c) => lacks(c.id, "exams"));

  // ---- Newest score of each quiz
  const scores: QuizScore[] = [];
  for (const q of [...quizzes.data!].sort((a, b) => +new Date(b.completedAt) - +new Date(a.completedAt))) {
    if (!scores.some((s) => s.lessonId === q.lessonId)) scores.push({ lessonId: q.lessonId, title: q.lessonTitle, percent: q.percent });
  }
  const openPractice = practice.data!.filter((c) => !c.locked);
  const mistakes = openPractice.length ? openPractice.reduce((n, c) => n + c.questions.filter((q) => q.missed).length, 0) : null;

  // ---- One suggestion, the most pressing first. Worked out here, so it shows even when the assistant is off.
  const tip = (() => {
    const exam = [...board.open.map((o) => o.exam), ...board.soon].find((e) => e.courseId === current.id);
    const again = exam ? lessonForExam(exam, lessons) : null;
    if (exam && again) {
      const opens = exam.opensAt ? new Date(exam.opensAt) : null;
      const left = opens ? daysBetween(now, opens) : 0;
      const by = opens && left > 0 ? (left < 7 ? `before ${weekday(opens)}’s exam` : "before your exam") : "before you start the exam";
      return { text: `Go over “${again.title}” ${by}`, action: again.duration ? `${again.duration} min lesson` : "Open lesson", href: lessonHref(again) };
    }
    if (plan && next && plan.targetDate >= today) {
      const doneToday = Array.from(finishedAt.values()).filter((t) => dayKey(new Date(t)) === today).length;
      const due = planDays(counted.filter((l) => !l.completed) as PlanLesson[], doneToday, today, plan.targetDate, plan.days).find((d) => d.day === today);
      if (due) return { text: `${plural(due.lessons.length, "lesson")} today keeps you on your plan`, action: "See the plan", href: "/student/study-plan" };
    }
    const { weeks, safe } = weekStreak(studied, now);
    if (next && !safe && weeks) return { text: `One lesson by Sunday keeps your ${plural(weeks, "week")} going`, action: next.duration ? `${next.duration} min lesson` : "Open lesson", href: lessonHref(next) };
    if (next && toGo <= 3) return { text: `Only ${plural(toGo, "lesson")} left in ${current.title}`, action: "Open the next one", href: lessonHref(next) };
    return null;
  })();

  const roadNote = !next
    ? "All lessons finished"
    : plan
      ? plan.targetDate >= today
        ? `Planned finish ${longDay(plan.targetDate)}`
        : "Your finish date has passed"
      : `${doneCount} of ${counted.length} lessons finished`;
  const canPlan = next && !lacks(current.id, "studyplan") && (!plan || plan.targetDate < today);

  return page(
    <div className="hm-grid">
      <div className="hm-col">
        {next ? (
          <ContinueCard
            greeting={greeting}
            href={lessonHref(next)}
            label={doneCount ? "Continue" : "Start here"}
            title={next.title}
            lines={[current.title, [next.duration ? `${next.duration} min` : "", next.contentType === "text" ? "reading" : next.contentType].filter(Boolean).join(" ")]}
            cover={current.cover}
          />
        ) : (
          <ContinueCard
            greeting={greeting}
            href={hasCertificate && current.done ? "/student/certificates" : `/student/my-courses/${current.id}`}
            label={current.done ? "Course finished" : "No open lesson"}
            title={current.title}
            lines={[hasCertificate && current.done ? "See your certificate" : "Look back at the lessons"]}
            cover={current.cover}
          />
        )}
        <ExamBoard
          board={board}
          now={now}
          prepareHref={(e) => (lacks(e.courseId, "practice") || !openPractice.some((c) => c.id === e.courseId && c.questions.length) ? `/student/my-courses/${e.courseId}` : "/student/practice")}
          locked={examsLocked ? { text: canAdd("exams") ? "Flow adds exams, certificates and practice tests to all your courses." : "Exams are not part of your plan.", href: canAdd("exams") ? "/student/shop?tab=features" : null } : null}
        />
      </div>

      <div className="hm-col">
        <CourseStrip courses={courses.slice(0, 2)} />
        <Card className="hm-way" label="Progress over time">
          <header>
            <div>
              <h2>{hasCertificate ? "Road to your certificate" : "Your way through the course"}</h2>
              <small>
                {roadNote}
                {canPlan ? <>{" "}<Link href="/student/study-plan">{plan ? "Pick a new one" : "Set a finish date"}</Link></> : null}
              </small>
            </div>
            {toGo ? <p><b>{toGo}</b>{toGo === 1 ? "lesson" : "lessons"}<br />to go</p> : null}
          </header>
          {past.length > 1 || ahead.length ? (
            <RoadChart past={past} ahead={ahead} total={counted.length} now={clock} />
          ) : (
            <p className="hm-empty">Finish your first lesson and the line starts here.</p>
          )}
        </Card>
        <StreakCard studied={studied} examDays={examDays} now={now} />
      </div>

      <div className="hm-col">
        {activeModule ? (
          <PathCard
            number={modules.indexOf(activeModule) + 1}
            count={modules.length}
            title={activeModule.title}
            lessons={activeModule.lessons}
            currentId={next?.id ?? null}
            finishedOn={(id) => (finishedAt.has(id) ? finishedText(finishedAt.get(id)!, now) : null)}
            lessonHref={lessonHref}
          />
        ) : null}
        <QuizCard scores={scores} mistakes={mistakes} />
        <AstraCard tip={tip} />
      </div>
    </div>,
  );
}
