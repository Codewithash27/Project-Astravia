import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Clock, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Arrows, useEnds } from "@/components/dashboard/admin-cards";
import { Card, CourseArt } from "@/components/dashboard/student-cards";
import { getCleanQuestionText, getQuestionImageUrl } from "@/components/exams/exam-view";
import { UpgradeHint } from "@/components/shop/upgrade-hint";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { normalizeExamType, parseMcqScoreFromFeedback } from "@/lib/exam-mcq";
import { useQuizScores, type QuizScoreGroup } from "@/lib/quiz-attempts";
import { cn } from "@/lib/utils";

type Course = { id: number; title: string; thumbnail: string | null };
type Exam = { id: number; title: string; courseId: number; examType: string };
type Attempt = { id: number; examId: number; startedAt: string; completedAt: string | null; reviewedAt: string | null; feedback: string | null; score: number | null; maxScore: number | null; answers: unknown };
type ExamQuestion = { id: number; text: string; imageUrl?: string | null };
type PracticeCourse = { id: number; questions: { key: string; text: string; options: { id: number; text: string }[]; rightId: number; missed: boolean }[] };

type Marks = { got: number; of: number; percent: number };
type Row = { id: string; title: string; course?: Course; courseTitle: string; at: string; marks: Marks | null } & (
  | { kind: "Quiz"; quiz: QuizScoreGroup }
  | { kind: "Exam"; mcq: boolean; attempt: Attempt }
);

const TABS = ["All", "Quizzes", "Exams"] as const;
type Tab = (typeof TABS)[number];
const inTab = (r: Row, tab: Tab) => tab === "All" || (tab === "Quizzes") === (r.kind === "Quiz");

const day = (d: string) => {
  // The year only when it could be mistaken: more than half a year away.
  const far = Math.abs(+new Date(d) - Date.now()) > 183 * 864e5;
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: far ? "numeric" : undefined });
};

function marksOf(mcq: boolean, a: Attempt): Marks | null {
  // Written papers have marks only after a teacher has checked them.
  if (!mcq && !a.reviewedAt) return null;
  if (a.score != null && a.maxScore) return { got: a.score, of: a.maxScore, percent: Math.round((a.score / a.maxScore) * 100) };
  const old = parseMcqScoreFromFeedback(a.feedback);
  return old && { got: old.score, of: old.maxScore, percent: old.percent };
}

function answersOf(a: Attempt): Record<string, string> {
  try {
    const raw = typeof a.answers === "string" ? JSON.parse(a.answers) : a.answers;
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

/** A quiz question by question, the mistakes first. */
function QuizBody({ quiz, locked }: { quiz: QuizScoreGroup; locked: boolean }) {
  const practice = useQuery<PracticeCourse[]>({ queryKey: ["/api/practice"], staleTime: 0, enabled: !locked });
  const list = (practice.data?.find((c) => c.id === quiz.courseId)?.questions ?? [])
    .filter((q) => q.key.startsWith(`${quiz.lessonId}-`))
    .sort((a, b) => Number(b.missed) - Number(a.missed));
  const wrong = quiz.latest.total - quiz.latest.score;
  return (
    <Card className="rs-all" label="Questions">
      <div className="rs-sum">
        <h2>{wrong ? `${wrong} to fix` : "All right"}</h2>
        <div>
          {wrong && list.length ? <Link href="/student/practice" className="hm-btn">Practise {wrong > 1 ? "them" : "it"}</Link> : null}
          <Link href={`/student/quiz/${quiz.courseId}/${quiz.moduleId}/${quiz.lessonId}`} className={cn("hm-btn", wrong && list.length && "soft")}>Take again</Link>
        </div>
      </div>
      {locked ? <p className="rs-say">The questions and their right answers come with the Practice test. <UpgradeHint feature="practice" /></p>
        : practice.isError && !practice.data ? <LoadAgain what="questions" retry={() => practice.refetch()} />
        : !practice.data ? <div className="rs-load hm-wait" />
        : !list.length ? <p className="rs-say">The questions of this quiz are not here any more.</p>
        : (
          <ol className="rs-qs" tabIndex={0} aria-label="Questions">
            {list.map((q) => (
              <li key={q.key} className={cn(q.missed && "no")}>
                <span className="rs-mk">{q.missed ? <X aria-label="Wrong" /> : <Check aria-label="Right" />}</span>
                <div>{q.text}<p>{q.missed ? "Right answer: " : null}<b>{q.options.find((o) => o.id === q.rightId)?.text}</b></p></div>
              </li>
            ))}
          </ol>
        )}
    </Card>
  );
}

/** An exam with the student's own answers and what the teacher wrote. */
function ExamBody({ attempt, mcq }: { attempt: Attempt; mcq: boolean }) {
  const questions = useQuery<ExamQuestion[]>({ queryKey: [`/api/exams/${attempt.examId}/questions`] });
  const answers = answersOf(attempt);
  const note = mcq ? "" : attempt.feedback?.trim();
  return (
    <Card className="rs-all" label="Your answers">
      <div className="rs-sum"><h2>Your answers</h2></div>
      {note ? <p className="rs-note"><small>Your teacher wrote</small>{note}</p> : null}
      {questions.isError && !questions.data ? <LoadAgain what="answers" retry={() => questions.refetch()} />
        : !questions.data ? <div className="rs-load hm-wait" />
        : !questions.data.length ? <p className="rs-say">The questions of this exam are not here any more.</p>
        : (
          <ol className="rs-qs" tabIndex={0} aria-label="Your answers">
            {questions.data.map((q, i) => {
              const image = getQuestionImageUrl(q);
              return (
                <li key={q.id}>
                  <span className="rs-mk" aria-hidden>{i + 1}</span>
                  <div>{getCleanQuestionText(q.text)}{image ? <img src={image} alt={`Picture for question ${i + 1}`} /> : null}<p><b>{answers[q.id] || "No answer"}</b></p></div>
                </li>
              );
            })}
          </ol>
        )}
    </Card>
  );
}

const LoadAgain = ({ what, retry }: { what: string; retry: () => void }) => (
  <div className="tp-none" role="alert">
    <p>Your {what} did not load.</p>
    <button type="button" className="hm-btn" onClick={retry}>Try again</button>
  </div>
);

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Every score from the first to the newest. It moves left and right, keeps the chosen result in view, and a dot opens its result. */
function Scores({ rows, chosen, onPick }: { rows: Row[]; chosen: string; onPick: (id: string) => void }) {
  const points = rows.flatMap((r) => (r.marks ? [{ id: r.id, title: r.title, at: r.at, percent: r.marks.percent }] : [])).reverse();
  const n = points.length;
  const fill = useId();
  const { ref, before, after, onScroll } = useEnds<HTMLDivElement>(n);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The newest is on the right, so start there.
    if (!placed.current) el.scrollLeft = el.scrollWidth;
    const dot = el.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement;
    if (dot) el.scrollTo({ left: dot.offsetLeft - (el.clientWidth - dot.offsetWidth) / 2, behavior: placed.current && !calm() ? "smooth" : "auto" });
    placed.current = true;
  }, [chosen, n, ref]);
  if (n < 2) return null;
  const line = points.map((p, i) => `${(i + 0.5) * 10},${100 - p.percent}`).join("L");
  return (
    <section className="rs-trend" aria-label="Your scores so far">
      <header>
        <h2>Your scores so far</h2>
        {before || after ? <Arrows back={before} on={after} labels={["Earlier", "Later"]} onMove={(step) => ref.current?.scrollBy({ left: step * ref.current.clientWidth * 0.8, behavior: calm() ? "auto" : "smooth" })} /> : null}
      </header>
      <div ref={ref} onScroll={onScroll} className={cn("rs-line", before && "before", after && "after")}>
        <ol>
          {points.map((p) => (
            <li key={p.id}>
              <button type="button" aria-pressed={p.id === chosen} title={p.title} aria-label={`${p.title}, ${p.percent}%, ${day(p.at)}`} onClick={() => onPick(p.id)} style={{ "--p": p.percent } as CSSProperties}>
                <b>{p.percent}%</b><i /><span>{day(p.at)}</span>
              </button>
            </li>
          ))}
        </ol>
        <svg viewBox={`0 0 ${n * 10} 100`} preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id={fill} x2="0" y2="1"><stop stopColor="rgb(var(--c-accent))" stopOpacity=".24" /><stop offset="1" stopColor="rgb(var(--c-accent))" stopOpacity="0" /></linearGradient></defs>
          <path d={`M${line}L${(n - 0.5) * 10},118L5,118Z`} fill={`url(#${fill})`} />
          <path d={`M${line}`} fill="none" stroke="rgb(var(--c-accent))" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </section>
  );
}

function Top({ row }: { row: Row }) {
  const { marks } = row;
  const tries = row.kind === "Quiz" ? row.quiz.attempts : [];
  const minutes = row.kind === "Exam" ? Math.max(1, Math.round((+new Date(row.at) - +new Date(row.attempt.startedAt)) / 6e4)) : 0;
  return (
    <section className="rs-top" aria-label={row.title}>
      <div>
        <div className="rs-big">
          {marks ? <><strong>{marks.percent}%</strong><span>{marks.got} of {marks.of} {row.kind === "Exam" && !row.mcq ? "marks" : "right"}</span></>
            : <span>{row.kind === "Exam" && row.attempt.reviewedAt ? "Checked by your teacher" : "Your teacher is marking it"}</span>}
        </div>
        <h2>{row.title}</h2>
        <p>{row.courseTitle} <span>· {day(row.at)}</span>{minutes ? <> <span>· took {minutes} min</span></> : null}</p>
        {tries.length > 1 ? <div className="rs-tries">{tries.slice(-3).map((t) => <span key={t.id}>Try {t.attemptNumber}: {t.percent}%</span>)}</div> : null}
      </div>
      <CourseArt key={row.id} cover={row.course?.thumbnail} />
    </section>
  );
}

export default function StudentResults() {
  const [tab, setTab] = useState<Tab>("All");
  const [picked, setPicked] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const quizzes = useQuizScores();
  const exams = useQuery<Exam[]>({ queryKey: ["/api/exams"] });
  const courses = useQuery<Course[]>({ queryKey: ["/api/courses"] });
  const attempts = useQuery<Attempt[]>({ queryKey: ["/api/exam-attempts/user"], refetchOnWindowFocus: "always" });
  const { lacks } = useStudentFeatures();

  const queries = [quizzes, exams, courses, attempts];
  const failed = queries.some((q) => q.isError && !q.data);
  const loading = !failed && queries.some((q) => !q.data);

  const all: Row[] = loading || failed ? [] : [
    ...quizzes.groups.map((quiz): Row => ({
      kind: "Quiz", id: `q${quiz.key}`, quiz, title: quiz.lessonTitle, courseTitle: quiz.courseTitle, at: quiz.latest.completedAt,
      course: courses.data!.find((c) => c.id === quiz.courseId),
      marks: { got: quiz.latest.score, of: quiz.latest.total, percent: quiz.latest.percent },
    })),
    ...attempts.data!.flatMap((attempt): Row[] => {
      // Exams the student can no longer open (course access ended) are not listed.
      const exam = exams.data!.find((e) => e.id === Number(attempt.examId));
      if (!exam || !attempt.completedAt) return [];
      const mcq = normalizeExamType(exam.examType) === "mcq";
      const course = courses.data!.find((c) => c.id === exam.courseId);
      return [{ kind: "Exam", id: `e${attempt.id}`, attempt, mcq, title: exam.title, course, courseTitle: course?.title ?? "Course removed", at: attempt.completedAt, marks: marksOf(mcq, attempt) }];
    }),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at));

  const both = new Set(all.map((r) => r.kind)).size > 1;
  const current = both ? tab : "All";
  const rows = all.filter((r) => inTab(r, current));
  const row = rows.find((r) => r.id === picked) ?? rows[0];

  const pick = (id: string) => {
    setPicked(id);
    // Where there is no room for two columns the result stands under the list.
    requestAnimationFrame(() => {
      const [list, one] = [".rs-rows", ".rs-one"].map((s) => document.querySelector(s)?.getBoundingClientRect());
      if (list && one && one.top >= list.bottom) document.querySelector(".rs-one")!.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
    });
  };

  // A dot on the graph can choose a result that is out of sight in the list.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = list.current;
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !on || el.scrollHeight <= el.clientHeight) return;
    const [box, mine] = [el.getBoundingClientRect(), on.getBoundingClientRect()];
    if (mine.top < box.top || mine.bottom > box.bottom - 26) el.scrollBy({ top: mine.top - box.top - (box.height - mine.height) / 2, behavior: calm() ? "auto" : "smooth" });
  }, [row?.id]);

  return (
    <DashboardLayout>
      <div className="hm barred rsp" aria-busy={loading}>
        <header className="hm-top co-top tp-bar">
          <MobileMenuButton />
          <h1>Results</h1>
          {both ? (
            <div className="tp-tabs" role="group" aria-label="Which results">
              {TABS.map((t) => <button key={t} type="button" aria-pressed={t === current} onClick={() => setTab(t)}>{t}<span>{all.filter((r) => inTab(r, t)).length}</span></button>)}
            </div>
          ) : null}
        </header>
        {failed ? <LoadAgain what="results" retry={() => queries.forEach((q) => q.isError && q.refetch())} />
          : loading ? <div className="rs"><Card className="rs-list hm-wait">{null}</Card><Card className="rs-all hm-wait">{null}</Card></div>
          : !row ? (
            <div className="tp-none">
              <p>No results yet. They show here after your first quiz or exam.</p>
              <Link href="/student/my-courses" className="hm-btn">Go to my courses</Link>
            </div>
          ) : (
            <div className="rs">
              <Card className="rs-list" label="Your results">
                <div ref={list} className={cn("rs-rows", rows.length > 5 && "many", full && "full")}>
                  {rows.map((r) => (
                    <button key={r.id} type="button" aria-pressed={r === row} onClick={() => pick(r.id)}>
                      <span title={r.title}><b>{r.title}</b><small>{r.kind} · {day(r.at)}</small></span>
                      {r.marks ? <em>{r.marks.percent}%</em> : <Clock aria-label="No marks yet" />}
                    </button>
                  ))}
                  {rows.length > 5 && !full ? <button type="button" className="rs-more" onClick={() => setFull(true)}>Show all {rows.length}</button> : null}
                </div>
                <Scores key={current} rows={rows} chosen={row.id} onPick={pick} />
              </Card>
              <div className="rs-one">
                <Top row={row} />
                {row.kind === "Quiz" ? <QuizBody key={row.id} quiz={row.quiz} locked={lacks(row.quiz.courseId, "practice")} /> : <ExamBody key={row.id} attempt={row.attempt} mcq={row.mcq} />}
              </div>
            </div>
          )}
      </div>
    </DashboardLayout>
  );
}
