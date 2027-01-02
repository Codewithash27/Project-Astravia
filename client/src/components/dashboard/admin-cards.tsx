import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight } from "lucide-react";
import coins from "@/assets/sales.webp";
import { Person } from "@/components/dashboard/person";
import { Card, plural } from "@/components/dashboard/student-cards";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { cn } from "@/lib/utils";
import { examPhase } from "@shared/exam-window";
import { plans, type PlanId } from "@shared/plans";
import { fromKey } from "@shared/study-plan";

type Step = { start: string; students: number };
export type AdminHome = {
  sales: Record<"thisMonth" | "lastMonth", { amount: number; orders: number }>;
  waiting: { questions: number; papers: number; oldestPaper: string | null; failed: { student: string; name: string; amount: number; at: string }[] };
  courses: { id: number; title: string; students: number; average: number }[];
  studying: { students: number; days: Step[]; weeks: Step[]; months: Step[]; lastSevenDays: number };
  batches: { id: number; name: string; time: string; trainer: string | null; students: number; average: number }[];
  exams: { id: number; title: string; course: string; opensAt: string | null; closesAt: string | null; of: number; took: number }[];
  plans: Record<PlanId, number>;
  newest: { id: number; name: string; photo: string | null; course: string | null; joined: string | null; paid: number }[];
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const shortDay = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const monthName = (d: Date) => d.toLocaleDateString("en-IN", { month: "long" });

// ---------------------------------------------------------------- Lists that scroll inside their card

/** Whether there is more to see before and after what is on screen, in either direction. */
export function useEnds<T extends HTMLElement>(watch: unknown) {
  const ref = useRef<T>(null);
  const [ends, setEnds] = useState({ before: false, after: false });
  const check = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const before = el.scrollTop > 4 || el.scrollLeft > 4;
    const after = el.scrollHeight - el.clientHeight - el.scrollTop > 4 || el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
    setEnds((e) => (e.before === before && e.after === after ? e : { before, after }));
  }, []);
  useLayoutEffect(check, [check, watch]);
  useEffect(() => {
    if (!ref.current) return;
    const size = new ResizeObserver(check);
    size.observe(ref.current);
    return () => size.disconnect();
  }, [check]);
  return { ref, ...ends, onScroll: check };
}

function ScrollList({ label, watch, children }: { label: string; watch: unknown; children: ReactNode }) {
  const { ref, before, after, onScroll } = useEnds<HTMLUListElement>(watch);
  return (
    <ul ref={ref} onScroll={onScroll} className={cn("ha-list", after && "more")} aria-label={label} tabIndex={before || after ? 0 : undefined}>
      {children}
    </ul>
  );
}

export function Arrows({ back, on, onMove, labels }: { back: boolean; on: boolean; onMove: (step: 1 | -1) => void; labels: [string, string] }) {
  return (
    <div className="ha-arrows">
      <button type="button" aria-label={labels[0]} disabled={!back} onClick={() => onMove(-1)}><ChevronLeft aria-hidden /></button>
      <button type="button" aria-label={labels[1]} disabled={!on} onClick={() => onMove(1)}><ChevronRight aria-hidden /></button>
    </div>
  );
}

// ---------------------------------------------------------------- Left

export function MoneyCard({ sales, now, greeting, action }: { sales: AdminHome["sales"]; now: Date; greeting: string; action: ReactNode }) {
  const amount = rupees(sales.thisMonth.amount);
  return (
    <div className="hm-card ha-money">
      <header>
        <h1>{greeting}</h1>
        {action}
      </header>
      <Link href="/admin/packages?tab=orders">
        <small>Collected in {monthName(now)}</small>
        <b className={cn(amount.length > 9 && "long")}>{amount}</b>
        <span className="hm-art"><img src={coins} alt="" draggable={false} /></span>
        <footer>
          <span>
            <span>{plural(sales.thisMonth.orders, "paid order")}</span>
            <span>{rupees(sales.lastMonth.amount)} in {monthName(new Date(now.getFullYear(), now.getMonth() - 1, 1))}</span>
          </span>
          <span className="hm-round"><ArrowUpRight aria-hidden /></span>
        </footer>
      </Link>
    </div>
  );
}

export function WaitingCard({ waiting }: { waiting: AdminHome["waiting"] }) {
  const { questions, papers, oldestPaper, failed } = waiting;
  return (
    <Card className="ha-wait">
      <h2>Waiting for you</h2>
      <div className="ha-count">
        <div>
          <b>{questions}</b>
          <p>{questions === 1 ? "question" : "questions"} in discussions</p>
        </div>
        {questions ? <Link href="/discussions" className="hm-btn">Reply</Link> : null}
      </div>
      <ScrollList label="More that waits for you" watch={waiting}>
        {papers ? (
          <li>
            <div><span>{plural(papers, "paper")} to grade</span>{oldestPaper ? <small>Oldest from {shortDay(oldestPaper)}</small> : null}</div>
            <Link href="/admin/grading" className="hm-btn soft">Grade</Link>
          </li>
        ) : null}
        {failed.map((f, i) => (
          <li key={i}>
            <div><span>{f.student}</span><small>{f.name} payment of {rupees(f.amount)} failed, {shortDay(f.at)}</small></div>
            <Link href="/admin/packages?tab=orders" className="hm-btn soft">See order</Link>
          </li>
        ))}
        {papers ? null : (
          <li>
            <div><span>Exam papers</span><small>Every written answer has marks</small></div>
            <Check className="ok" aria-hidden />
          </li>
        )}
      </ScrollList>
    </Card>
  );
}

// ---------------------------------------------------------------- Middle

export function CourseAverages({ courses }: { courses: AdminHome["courses"] }) {
  const { ref, before, after, onScroll } = useEnds<HTMLElement>(courses);
  if (!courses.length) return <Card className="ha-line">No courses yet<Link href="/admin/courses?new">Add the first one</Link></Card>;
  const shown = Math.min(4, courses.length);
  const parts = Math.round(28 / shown);
  return (
    <section
      ref={ref}
      onScroll={onScroll}
      className={cn("hm-card ha-courses", after && "more")}
      style={{ "--n": shown } as React.CSSProperties}
      aria-label="Average progress in each course"
      tabIndex={before || after ? 0 : undefined}
    >
      {courses.map((c) => (
        <Link key={c.id} href={`/admin/courses/${c.id}/progress`} title={`${c.title}, ${c.students ? plural(c.students, "student") : "no students yet"}`}>
          <small>{c.title}</small>
          <span>
            <b>{c.average}%</b>
            <span className="hm-segs" style={{ gridTemplateColumns: `repeat(${parts}, 1fr)` }} aria-hidden>
              {Array.from({ length: parts }, (_, i) => <i key={i} className={i < Math.round((c.average / 100) * parts) ? "first" : undefined} />)}
            </span>
          </span>
        </Link>
      ))}
    </section>
  );
}

const views = [
  { id: "days", label: "Days", shown: 7 },
  { id: "weeks", label: "Weeks", shown: 6 },
  { id: "months", label: "Months", shown: 6 },
] as const;
type View = (typeof views)[number]["id"];

export function StudyingCard({ studying }: { studying: AdminHome["studying"] }) {
  const [view, setView] = useState<View>("weeks");
  const steps = studying[view];
  const total = studying.students;
  const { ref, before, after, onScroll } = useEnds<HTMLOListElement>(steps);
  // The newest is on the right, so start there.
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth;
  }, [view, ref]);

  const last = steps.length - 1;
  const most = Math.max(...steps.map((s) => s.students));
  const best = most ? steps.map((s) => s.students).lastIndexOf(most) : -1;
  const label = (s: Step, i: number) => {
    const d = fromKey(s.start);
    if (view === "months") return d.toLocaleDateString("en-IN", { month: "short" });
    if (view === "weeks") return i === last ? "Now" : shortDay(d);
    return i === last ? "Today" : last - i < 7 ? d.toLocaleDateString("en-IN", { weekday: "short" }) : shortDay(d);
  };
  const [count, when] =
    view === "days"
      ? [studying.lastSevenDays, "studied in the last 7 days"]
      : view === "weeks"
        ? [steps[last - 1].students, "studied last week"]
        : [steps[last].students, `studied in ${monthName(fromKey(steps[last].start))}`];

  return (
    <Card className="ha-study">
      <header>
        <h2>Students studying</h2>
        <div className="ha-switch" role="group" aria-label="Period">
          {views.map((v) => <button key={v.id} type="button" aria-pressed={v.id === view} onClick={() => setView(v.id)}>{v.label}</button>)}
        </div>
      </header>
      <div className="ha-sum">
        {total ? <p><b>{count}<small> of {total}</small></b> {when}</p> : <p>Add a student and their study days show here.</p>}
        {before || after ? (
          <Arrows back={before} on={after} labels={["Earlier", "Later"]} onMove={(step) => ref.current?.scrollBy({ left: step * ref.current.clientWidth * 0.9, behavior: "smooth" })} />
        ) : null}
      </div>
      <ol ref={ref} onScroll={onScroll} style={{ "--n": Math.min(views.find((v) => v.id === view)!.shown, steps.length) } as React.CSSProperties} tabIndex={before || after ? 0 : undefined} aria-label={`Students who studied, by ${view}`}>
        {steps.map((s, i) => {
          const height = s.students && total ? Math.max(14, Math.min(100, (s.students / total) * 100)) : 0;
          const inside = height > 24;
          return (
            <li key={s.start} className={cn(i === best && "best", i === last && "now")}>
              <span className="bar">
                <i style={{ height: `${height}%` }} />
                <b className={inside ? "in" : undefined} style={{ bottom: `calc(${height}% ${inside ? "- 28px" : "+ 6px"})` }}>{s.students || <span className="sr-only">0</span>}</b>
              </span>
              <span>{label(s, i)}</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function Gauge({ percent }: { percent: number }) {
  const id = useId();
  const arc = "M20 88A70 70 0 0 1 160 88";
  const length = Math.PI * 70;
  const angle = Math.PI * (1 - percent / 100);
  const [x, y] = [90 + 70 * Math.cos(angle), 88 - 70 * Math.sin(angle)];
  return (
    <div className="ha-gauge">
      <svg viewBox="0 0 180 100" aria-hidden>
        <defs>
          <linearGradient id={`${id}a`}><stop stopColor="var(--p2)" /><stop offset="1" stopColor="var(--p1)" /></linearGradient>
          <pattern id={`${id}b`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="7" height="7" fill="rgb(var(--c-veil) / .05)" />
            <rect width="2" height="7" fill="rgb(var(--c-veil) / .15)" />
          </pattern>
        </defs>
        <path d={arc} fill="none" stroke={`url(#${id}b)`} strokeWidth="22" />
        <path d={arc} fill="none" stroke={`url(#${id}a)`} strokeWidth="22" strokeDasharray={`${(percent / 100) * length} ${length}`} />
        <circle cx={x} cy={y} r="11" fill="#fff" />
        <circle cx={x} cy={y} r="4.5" fill="var(--p2)" />
      </svg>
      <b>{percent}%</b>
    </div>
  );
}

export function BatchesCard({ batches }: { batches: AdminHome["batches"] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const batch = batches.find((b) => b.id === picked) ?? batches[0];
  if (!batch) {
    return (
      <Card className="ha-batches none">
        <h2>Batches</h2>
        <p>No batch running now</p>
        <Link href="/admin/batches" className="hm-btn soft">Open batches</Link>
      </Card>
    );
  }
  return (
    <Card className="ha-batches">
      <div aria-live="polite">
        <h2>Batches</h2>
        <Gauge percent={batch.average} />
        <p>{batch.trainer ?? "No trainer"}<small>{batch.time}</small></p>
      </div>
      <ScrollList label="Choose a batch" watch={batches}>
        {batches.map((b) => (
          <li key={b.id}>
            <button type="button" aria-pressed={b === batch} title={b.name} onClick={() => setPicked(b.id)}>
              <span>{b.name}</span>
              <small>{plural(b.students, "student")}</small>
              <i><i style={{ width: `${b.average}%` }} /></i>
            </button>
          </li>
        ))}
      </ScrollList>
    </Card>
  );
}

// ---------------------------------------------------------------- Right

function ExamRow({ exam }: { exam: AdminHome["exams"][number] }) {
  const squares = Math.min(exam.of, 4);
  return (
    <li>
      <Link href="/admin/exams">
        <div>
          <span>{exam.title}</span>
          <small className="ha-pair">
            <span>{exam.course},</span>
            <span>{exam.of ? `${exam.took} of ${exam.of} took it` : "no students yet"}</span>
          </small>
          {exam.closesAt ? <small>Open until {shortDay(exam.closesAt)}</small> : null}
        </div>
        <span className="ha-dots" aria-hidden>
          {Array.from({ length: squares }, (_, i) => <i key={i} className={i < Math.round((exam.took / exam.of) * squares) ? "on" : undefined} />)}
        </span>
      </Link>
    </li>
  );
}

/** The next exam with a date, then the ones students can take now. `now` moves on by itself, and so does the card. */
export function ExamsCard({ exams, now }: { exams: AdminHome["exams"]; now: number }) {
  const [at, setAt] = useState(0);
  const soon = exams.filter((e) => examPhase(e, now) === "soon").sort((a, b) => +new Date(a.opensAt!) - +new Date(b.opensAt!));
  const open = exams.filter((e) => examPhase(e, now) === "open");
  const groups = [
    { label: "Open now", list: open.filter((e) => e.closesAt).sort((a, b) => +new Date(a.closesAt!) - +new Date(b.closesAt!)) },
    { label: "No fixed date", list: open.filter((e) => !e.closesAt) },
  ].filter((g) => g.list.length);
  const index = Math.min(at, soon.length - 1);
  const next = soon[index];
  const opens = next ? new Date(next.opensAt!) : null;
  return (
    <Card className="ha-exams">
      <header>
        {next && opens ? (
          <>
            <span className="ha-date"><small>{opens.toLocaleDateString("en-IN", { month: "short" })}</small>{opens.getDate()}</span>
            <div>
              <h2><Link href="/admin/exams">{next.title}</Link></h2>
              <small className="ha-pair">
                <span>{next.course},</span>
                <span>{opens.toLocaleDateString("en-IN", { weekday: "short" })} {opens.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
              </small>
            </div>
            {soon.length > 1 ? <Arrows back={index > 0} on={index < soon.length - 1} labels={["Exam before", "Next exam"]} onMove={(step) => setAt(index + step)} /> : null}
          </>
        ) : (
          <div>
            <h2>No exam planned</h2>
            <small>An exam with a start date shows here</small>
          </div>
        )}
      </header>
      {groups.length ? (
        <ScrollList label="Exams students can take now" watch={open.length}>
          {groups.map((g) => [<li key={g.label} className="cap">{g.label}</li>, ...g.list.map((e) => <ExamRow key={e.id} exam={e} />)])}
        </ScrollList>
      ) : null}
    </Card>
  );
}

export function PlanStrip({ counts }: { counts: AdminHome["plans"] }) {
  return (
    <Card className="ha-plans" label="Students on each plan">
      {plans.map((p) => (
        <div key={p.id}>
          <PlanEmblem plan={p.id} size={46} />
          <b>{counts[p.id]}</b>
          <small>{p.label}</small>
        </div>
      ))}
    </Card>
  );
}

export function NewStudents({ students }: { students: AdminHome["newest"] }) {
  return (
    <Card className="ha-new">
      <h2><Link href="/admin/students">New students</Link></h2>
      {students.length ? (
        <ScrollList label="New students" watch={students}>
          {students.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/students/${s.id}`}>
                <span className={`ha-face c${s.id % 4}`}><Person name={s.name} photo={s.photo} /></span>
                <div>
                  <span>{s.name}</span>
                  {s.course && s.joined ? <small className="ha-pair"><span>{s.course},</span><span>{shortDay(s.joined)}</span></small> : <small>No course yet</small>}
                </div>
                <b className={s.paid ? undefined : "no"}>{s.paid ? rupees(s.paid) : "Not paid"}</b>
              </Link>
            </li>
          ))}
        </ScrollList>
      ) : (
        <p>No students yet. <Link href="/admin/students?new">Add the first one</Link></p>
      )}
    </Card>
  );
}
