import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { sortExams, type Attempt, type Exam } from "@/components/dashboard/exam-board";
import { useAuth } from "@/hooks/use-auth";
import { countedLessons, type Module } from "@/lib/study-progress";

type Enrollment = { courseId: number; enrolledAt: string; completedAt: string | null; progress: number; course: { title: string } | null };
type Log = { activityType: string; courseId: number | null; timestamp: string };
type PracticeCourse = { id: number; locked: boolean; questions: { missed: boolean }[] };

/** Something to begin with: a question for Astra, or a page that does the job better. */
export type Starter = { title: string; hint: string } & ({ prompt: string } | { href: string });

/** Three things worth asking now, from the student's own lesson, quizzes and exams. */
export function useStarters(courseId: number | null): Starter[] {
  const { user } = useAuth();
  const student = { enabled: user?.role === "student" };
  const { data: enrollments } = useQuery<Enrollment[]>({ queryKey: ["/api/enrollments/user"], ...student });
  const { data: logs } = useQuery<Log[]>({ queryKey: ["/api/activity-logs/user"], ...student });
  const { data: practice } = useQuery<PracticeCourse[]>({ queryKey: ["/api/practice"], ...student });
  const { data: exams } = useQuery<Exam[]>({ queryKey: ["/api/exams"], ...student });
  const { data: attempts } = useQuery<Attempt[]>({ queryKey: ["/api/exam-attempts/user"], ...student });

  // The course picked in the chat, else the unfinished one studied last
  const course = useMemo(() => {
    const mine = (enrollments ?? []).filter((e) => e.course && (courseId === null || e.courseId === courseId));
    const studied = (e: Enrollment) =>
      Math.max(+new Date(e.enrolledAt), ...(logs ?? []).filter((l) => l.activityType === "lesson_complete" && l.courseId === e.courseId).map((l) => +new Date(l.timestamp)));
    const done = (e: Enrollment) => Number(!!e.completedAt || Number(e.progress) >= 100);
    return [...mine].sort((a, b) => done(a) - done(b) || studied(b) - studied(a))[0] ?? null;
  }, [enrollments, logs, courseId]);
  const { data: progress } = useQuery<{ modules: Module[] }>({ queryKey: [`/api/course-progress/${course?.courseId}`], enabled: !!course });

  return useMemo(() => {
    const list: Starter[] = [];
    const inScope = (id: number) => courseId === null || id === courseId;

    const next = progress ? countedLessons(progress.modules).find((l) => !l.completed) : null;
    if (next) list.push({ title: `Explain “${next.title}” simply`, hint: "Your next lesson", prompt: `Explain "${next.title}" in simple words, with one example.` });

    const mistakes = (practice ?? []).filter((c) => !c.locked && inScope(c.id)).reduce((n, c) => n + c.questions.filter((q) => q.missed).length, 0);
    if (mistakes) list.push({ title: mistakes === 1 ? "Go over my quiz mistake" : `Go over my ${mistakes} quiz mistakes`, hint: "Opens your practice test", href: "/student/practice" });

    const ids = new Set((enrollments ?? []).map((e) => e.courseId));
    const open = exams && attempts ? sortExams(exams.filter((e) => ids.has(e.courseId) && inScope(e.courseId)), attempts, Date.now()).open[0]?.exam : null;
    if (open) list.push({ title: `Quiz me before “${open.title}”`, hint: "This exam is open now", prompt: `Ask me 3 quick questions to prepare for "${open.title}", with the answers at the end.` });

    const about = course?.course?.title;
    if (about) {
      list.push({ title: `Sum up ${about}`, hint: "The key points, in short", prompt: `Summarise the key points of "${about}" as short bullet points.` });
      list.push({ title: "How far have I got?", hint: "Your progress in each course", prompt: "How far have I got?" });
    }
    return list.slice(0, 3);
  }, [progress, practice, exams, attempts, enrollments, course, courseId]);
}
