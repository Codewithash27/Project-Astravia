import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { CourseCover, courseTone } from "@/components/courses/course-cover";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Card, CourseArt } from "@/components/dashboard/student-cards";
import { Ring } from "@/components/exams/exam-table";
import { UpgradeHint } from "@/components/shop/upgrade-hint";
import { useNow } from "@/hooks/use-now";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { normalizeExamType, parseMcqScoreFromFeedback } from "@/lib/exam-mcq";
import { cn } from "@/lib/utils";
import { examPhase } from "@shared/exam-window";

type Course = { id: number; title: string; thumbnail: string | null };
type Exam = { id: number; title: string; description: string | null; courseId: number; acceptingResponses: boolean | null; duration: number | null; examType: string; opensAt: string | null; closesAt: string | null };
type Attempt = { examId: number; completedAt: string | null; reviewedAt: string | null; feedback: string | null; score: number | null; maxScore: number | null; timeUp?: boolean };

type State = "started" | "open" | "soon" | "done" | "closed";
type Row = { exam: Exam; course: Course; state: State; mcq: boolean; attempt?: Attempt; marks: { score: number; of: number; percent: number } | null };

const ORDER: Record<State, number> = { started: 0, open: 1, soon: 2, done: 3, closed: 4 };
const CHIP: Record<State, [look: string, label: string]> = {
  started: ["live", "Started"],
  open: ["live", "Open now"],
  soon: ["scheduled", "Not open yet"],
  done: ["closed", "Being marked"],
  closed: ["closed", "Closed"],
};
const TABS: [id: string, label: string, has: (s: State) => boolean][] = [
  ["all", "All", () => true],
  ["take", "To take", (s) => s === "started" || s === "open"],
  ["soon", "Coming up", (s) => s === "soon"],
  ["done", "Done", (s) => s === "done" || s === "closed"],
];

const day = (d: string) => {
  const date = new Date(d);
  const away = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  if (away === 0) return "today";
  if (away === 1) return "tomorrow";
  // The year only when it could be mistaken: more than half a year away.
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: Math.abs(away) > 183 ? "numeric" : undefined });
};
const moment = (d: string) => `${day(d)}, ${new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;

function marksOf(mcq: boolean, a?: Attempt): Row["marks"] {
  // Written papers have marks only after a teacher has checked them.
  if (!a || (!mcq && !a.reviewedAt)) return null;
  if (a.score != null && a.maxScore) return { score: a.score, of: a.maxScore, percent: Math.round((a.score / a.maxScore) * 100) };
  const old = parseMcqScoreFromFeedback(a.feedback);
  return old && { score: old.score, of: old.maxScore, percent: old.percent };
}

function stateOf(exam: Exam, attempts: Attempt[], now: number): State {
  const mine = attempts.filter((a) => Number(a.examId) === exam.id);
  if (mine.some((a) => a.completedAt)) return "done";
  const started = mine.some((a) => !a.timeUp);
  const phase = examPhase(exam, now);
  if (exam.acceptingResponses === false || (phase === "over" && !started)) return "closed";
  if (phase === "soon") return "soon";
  return started ? "started" : "open";
}

function whenOf({ exam, state, attempt }: Row) {
  if (state === "done") return `Taken ${day(attempt!.completedAt!)}`;
  if (state === "soon") return `Opens ${moment(exam.opensAt!)}`;
  if (state === "started") return "Time is running";
  if (state === "closed") return exam.closesAt && +new Date(exam.closesAt) < Date.now() ? `Closed ${day(exam.closesAt)}` : "Closed by your teacher";
  return exam.closesAt ? `Start by ${moment(exam.closesAt)}` : "Any time";
}

/** Days, hours and minutes; in the last day the seconds too. */
function Countdown({ to, onEnd }: { to: string; onEnd: () => void }) {
  const now = useNow(1000);
  const left = Math.max(0, Math.ceil((+new Date(to) - now) / 1000));
  useEffect(() => {
    if (!left) onEnd();
  }, [left === 0]);
  const [d, h, m, s] = [Math.floor(left / 86400), Math.floor((left % 86400) / 3600), Math.floor((left % 3600) / 60), left % 60];
  const parts: [number, string][] = d ? [[d, d === 1 ? "day" : "days"], [h, "hours"], [m, "min"]] : [[h, "hours"], [m, "min"], [s, "sec"]];
  return (
    <>
      <h3>Opens in</h3>
      <div className="mx-count" role="timer" aria-label={`Opens ${moment(to)}`}>
        {parts.map(([n, unit]) => <span key={unit} aria-hidden><b>{String(n).padStart(2, "0")}</b>{unit}</span>)}
      </div>
    </>
  );
}

/** The chosen exam: what it is, how it went or when it opens, and the one thing to do now. */
function Side({ row, practice, onOpen }: { row: Row; practice: boolean; onOpen: () => void }) {
  const { exam, course, state, mcq, attempt, marks } = row;
  const ahead = state === "open" || state === "soon" || state === "started";
  const facts: [string, string][] = [];
  if (exam.duration) facts.push(["Time", `${exam.duration} min`]);
  facts.push(["Type", mcq ? "Multiple choice" : "Written"]);
  if (ahead) facts.push(["Marks", mcq ? "Right away" : "By your teacher"], ["Tries", "One only"]);
  if (state === "soon") facts.push(["Opens", moment(exam.opensAt!)]);
  if (ahead && state !== "started" && exam.closesAt) facts.push(["Start by", moment(exam.closesAt)]);
  if (state === "done") facts.push(["Taken", day(attempt!.completedAt!)]);
  const note = !mcq && marks ? attempt?.feedback?.trim() : "";
  return (
    <aside className="mx-side" aria-label={exam.title}>
      <div className={cn("mx-top", `k${courseTone(course)}`)}>
        <CourseArt cover={course.thumbnail} />
        <h2>{exam.title}</h2>
        {exam.description ? <p>{exam.description}</p> : null}
      </div>
      <Card className="mx-low" label="About this exam">
        {state === "soon" ? <Countdown to={exam.opensAt!} onEnd={onOpen} /> : null}
        {marks ? (
          <div className="mx-mark"><Ring value={marks.percent} /><p><b>{marks.score} of {marks.of}</b><span>{mcq ? "answers right" : "marks"}</span></p></div>
        ) : state === "done" ? <p className="mx-say">Your teacher is marking it. The marks will show here.</p> : null}
        {note ? <p className="mx-note">{note}</p> : null}
        {state === "closed" ? <p className="mx-say">This exam is closed. Ask your teacher if you still need to take it.</p> : null}
        <dl className={cn(facts.length === 3 && "three")}>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {state === "open" || state === "started" ? (
          <div className="mx-do">
            <a className="hm-btn" href={`/student/take-exam/${exam.id}`} target="_blank" rel="noopener noreferrer" title="Opens in a new tab">{state === "started" ? "Continue exam" : "Start exam"}</a>
            {practice && state === "open" ? <Link href="/student/practice" className="mx-alt">Practise first</Link> : null}
          </div>
        ) : state === "soon" && practice ? (
          <div className="mx-do"><Link href="/student/practice" className="hm-btn">Practise for it</Link></div>
        ) : marks ? (
          <div className="mx-do"><Link href="/student/results" className="hm-btn">See your result</Link></div>
        ) : null}
      </Card>
    </aside>
  );
}

export default function StudentUpcomingExams() {
  const clock = useNow();
  const [opened, setOpened] = useState(0);
  const now = Math.max(clock, opened);
  const [tab, setTab] = useState("all");
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<number | null>(null);

  const exams = useQuery<Exam[]>({ queryKey: ["/api/exams"] });
  const courses = useQuery<Course[]>({ queryKey: ["/api/courses"] });
  // The exam itself runs in another tab: look again when the student comes back.
  const attempts = useQuery<Attempt[]>({ queryKey: ["/api/exam-attempts/user"], refetchOnWindowFocus: "always" });
  const { lacks } = useStudentFeatures();
  const without = (courses.data ?? []).filter((c) => lacks(c.id, "exams"));

  const queries = [exams, courses, attempts];
  const failed = queries.some((q) => q.isError && !q.data);
  const loading = !failed && queries.some((q) => !q.data);

  const all: Row[] = loading || failed ? [] : exams.data!.map((exam) => {
    const mcq = normalizeExamType(exam.examType) === "mcq";
    const attempt = attempts.data!.find((a) => Number(a.examId) === exam.id && a.completedAt);
    return {
      exam, mcq, attempt,
      course: courses.data!.find((c) => c.id === exam.courseId) ?? { id: exam.courseId, title: "Course removed", thumbnail: null },
      state: stateOf(exam, attempts.data!, now),
      marks: marksOf(mcq, attempt),
    };
  }).sort((a, b) => ORDER[a.state] - ORDER[b.state]
    || (a.state === "soon" ? +new Date(a.exam.opensAt!) - +new Date(b.exam.opensAt!) : 0)
    || (a.state === "done" ? +new Date(b.attempt!.completedAt!) - +new Date(a.attempt!.completedAt!) : 0)
    || b.exam.id - a.exam.id);

  // Tabs help when there is more than one kind, search when there are many.
  const tabs = TABS.filter(([, , has]) => all.some((r) => has(r.state)));
  const current = tabs.length > 2 ? tabs.find(([id]) => id === tab) ?? TABS[0] : TABS[0];
  const many = all.length > 6;
  const q = many ? find.trim().toLowerCase() : "";
  const rows = all.filter((r) => current[2](r.state) && `${r.exam.title} ${r.course.title}`.toLowerCase().includes(q));
  const row = rows.find((r) => r.exam.id === picked) ?? rows[0];

  const pick = (id: number) => {
    setPicked(id);
    // On a phone the details stand under the list.
    requestAnimationFrame(() => {
      const el = document.querySelector(".mx-side");
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };

  return (
    <DashboardLayout>
      <div className="hm barred">
        <div className={cn("mx", !row && "alone")} aria-busy={loading}>
          <Card className={cn("tp-card ex", loading && "hm-wait", all.length > 0 && all.length <= 6 && "few")}>
            <header className="hm-top co-top tp-bar">
              <MobileMenuButton />
              <h1>My exams</h1>
              {tabs.length > 2 ? (
                <div className="tp-tabs" role="group" aria-label="Which exams">
                  {tabs.map(([id, label, has]) => (
                    <button key={id} type="button" aria-pressed={id === current[0]} onClick={() => setTab(id)}>{label}<span>{all.filter((r) => has(r.state)).length}</span></button>
                  ))}
                </div>
              ) : null}
              {many ? <label className="tp-find"><Search aria-hidden /><input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" aria-label="Search exams or courses" /></label> : null}
            </header>
            {failed ? (
              <div className="tp-none" role="alert">
                <p>Your exams did not load.</p>
                <button type="button" className="hm-btn" onClick={() => queries.forEach((x) => x.isError && x.refetch())}>Try again</button>
              </div>
            ) : loading ? null : rows.length ? (
              <div className="tp-scroll">
                <table className="tp-table">
                  <thead><tr><th scope="col">Exam</th><th scope="col" className="mx-time">Time</th><th scope="col" className="mx-when">When</th><th scope="col">Status</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.exam.id} className={cn(r === row && "on")} onClick={() => pick(r.exam.id)}>
                        <td className="tp-course">
                          <button type="button" className="tp-cell" aria-pressed={r === row}>
                            <CourseCover course={r.course} />
                            <span title={r.exam.title}><b>{r.exam.title}</b><small>{r.course.title}</small></span>
                          </button>
                        </td>
                        <td className="ex-time mx-time">{r.exam.duration ? `${r.exam.duration} min` : "No limit"}<small>{r.mcq ? "Multiple choice" : "Written"}</small></td>
                        <td className="mx-when">{whenOf(r)}</td>
                        <td className="ex-state">{r.marks ? <Ring value={r.marks.percent} /> : <span className={cn("ex-chip", CHIP[r.state][0])}>{CHIP[r.state][1]}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="tp-none">
                {all.length ? <p>No exam matches this search.</p>
                  : without.length && without.length === courses.data!.length ? <p>Exams are not in your plan. Your lessons work as usual. <UpgradeHint feature="exams" /></p>
                  : <p>No exams yet. They show here when your teacher adds one.</p>}
              </div>
            )}
            {all.length && without.length ? <p className="mx-plan">Exams are not in your plan for {without.map((c) => c.title).join(", ")}.</p> : null}
          </Card>
          {row ? <Side key={row.exam.id} row={row} practice={!lacks(row.course.id, "practice")} onOpen={() => setOpened(Date.now())} /> : null}
        </div>
      </div>
    </DashboardLayout>
  );
}
