import { useMemo, type ReactNode } from "react";
import { FileText } from "lucide-react";
import { Person } from "@/components/dashboard/person";

// Shared by the admin's page about a student and the student's own profile.

export type Attempt = {
  id: number; examId: number; startedAt: string; completedAt: string | null; reviewedAt: string | null; score: number | null; maxScore: number | null;
  exam?: { title: string; examType: string };
  timeUp?: boolean;
};

const WEEKS = 14;
const dayKey = (d: Date) => d.toLocaleDateString("en-CA");
export const day = (d: string | Date, year = false) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: year ? "numeric" : undefined });
export const average = (n: number[]) => Math.round(n.reduce((a, b) => a + b, 0) / n.length);

/** Marks count once they are final: a multiple choice exam right away, a written one after a teacher looked at it. */
export const percentOf = (a: Attempt) =>
  a.completedAt && a.score !== null && a.maxScore && (a.exam?.examType === "mcq" || a.reviewedAt) ? Math.round((a.score / a.maxScore) * 100) : null;

export function ProgressFace({ name, photo, percent, children }: { name: string; photo?: string | null; percent: number | null; children?: ReactNode }) {
  return (
    <div className="sp-av" title={percent === null ? undefined : `Average progress ${percent}%`}>
      <svg viewBox="0 0 132 132" aria-hidden>
        <circle cx="66" cy="66" r="62" />
        {percent ? <circle className="fg" cx="66" cy="66" r="62" pathLength="100" strokeDasharray={`${percent} 100`} /> : null}
      </svg>
      <Person name={name} photo={photo} />
      {percent === null ? null : <b><span className="sr-only">Average progress </span>{percent}%</b>}
      {children}
    </div>
  );
}

/** One box for each day of the last weeks, Monday on top; darker when more lessons were finished. */
export function LessonDays({ lessons }: { lessons: string[] }) {
  const { days, marks } = useMemo(() => {
    const done = new Map<string, number>();
    for (const l of lessons) done.set(dayKey(new Date(l)), (done.get(dayKey(new Date(l))) ?? 0) + 1);
    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) - (WEEKS - 1) * 7);
    const days = Array.from({ length: WEEKS * 7 }, (_, i) => {
      const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
      return { date, count: done.get(dayKey(date)) ?? 0, later: date > today };
    });
    return { days, marks: days.filter((_, i) => i % 28 === 0).map((d) => day(d.date)) };
  }, [lessons]);
  return (
    <div className="sp-days">
      <div className="sp-heat" aria-hidden>
        {days.map(({ date, count, later }) => (
          <i key={+date} className={later ? "no" : count ? `l${Math.min(count, 3)}` : undefined} title={later ? undefined : `${day(date)}: ${count} ${count === 1 ? "lesson" : "lessons"}`} />
        ))}
      </div>
      <div className="sp-mon" aria-hidden>{marks.map((m) => <span key={m}>{m}</span>)}<span>Today</span></div>
    </div>
  );
}

export function ExamScores({ attempts }: { attempts: Attempt[] }) {
  if (!attempts.length) return <div className="sp-none"><FileText aria-hidden />No exam taken yet</div>;
  return (
    <ul className="sp-bars" tabIndex={0} aria-label="Exam scores">
      {attempts.map((a) => {
        const percent = percentOf(a);
        return (
          <li key={a.id}>
            <div>{percent === null ? <i className="wait"><b>{a.completedAt ? "To check" : a.timeUp ? "Time up" : "Started"}</b></i> : <i style={{ height: `${Math.max(percent, 24)}%` }}><b>{percent}%</b></i>}</div>
            <p>{a.exam?.title ?? "Deleted exam"}<small>{percent === null ? "" : `${a.score} of ${a.maxScore}, `}{day(a.completedAt ?? a.startedAt)}</small></p>
          </li>
        );
      })}
    </ul>
  );
}
