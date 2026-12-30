import type { ReactNode } from "react";
import { Link } from "wouter";
import { Card } from "@/components/dashboard/student-cards";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { normalizeExamType } from "@/lib/exam-mcq";
import { daysBetween } from "@/lib/study-progress";
import { examPhase } from "@shared/exam-window";

export type Exam = { id: number; title: string; description: string | null; courseId: number; duration: number; examType: string; acceptingResponses: boolean | null; opensAt: string | null; closesAt: string | null };
export type Attempt = { examId: number; completedAt: string | null; reviewedAt: string | null; timeUp?: boolean; score: number | null; maxScore: number | null };
type Finished = { exam: Exam; result: string };

/** What is coming, what can be started now, and what is done, soonest or newest first. */
export function sortExams(exams: Exam[], attempts: Attempt[], now: number) {
  const soon: Exam[] = [];
  const open: { exam: Exam; started: boolean }[] = [];
  const done: (Finished & { at: number })[] = [];
  for (const exam of exams) {
    const mine = attempts.filter((a) => a.examId === exam.id);
    const finished = mine.find((a) => a.completedAt);
    if (finished) {
      const marked = finished.score != null && !!finished.maxScore && (normalizeExamType(exam.examType) === "mcq" || !!finished.reviewedAt);
      done.push({ exam, at: +new Date(finished.completedAt!), result: marked ? `${Math.round((finished.score! / finished.maxScore!) * 100)}%` : "Being checked" });
      continue;
    }
    if (exam.acceptingResponses === false) continue;
    const phase = examPhase(exam, now);
    const started = mine.some((a) => !a.timeUp);
    if (phase === "soon") soon.push(exam);
    else if (phase === "open" || started) open.push({ exam, started });
  }
  soon.sort((a, b) => +new Date(a.opensAt!) - +new Date(b.opensAt!));
  // One already started comes first, then the one that closes soonest
  const closes = (e: Exam) => (e.closesAt ? +new Date(e.closesAt) : Infinity);
  open.sort((a, b) => Number(b.started) - Number(a.started) || (closes(a.exam) === closes(b.exam) ? 0 : closes(a.exam) - closes(b.exam)));
  done.sort((a, b) => b.at - a.at);
  return { soon, open, done };
}

const kind = (e: Exam) => (normalizeExamType(e.examType) === "mcq" ? "multiple choice" : "written");
const about = (e: Exam) => `${e.duration} min, ${kind(e)}`;
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }).replace(",", "")}, ${d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
};

function Row({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <li>
      <div>
        <span>{title}</span>
        <small>{detail}</small>
      </div>
      {children}
    </li>
  );
}

export function ExamBoard({ board, now, prepareHref, locked }: {
  board: ReturnType<typeof sortExams>;
  now: Date;
  prepareHref: (e: Exam) => string;
  /** Shown instead when no course on this plan opens exams. */
  locked: { text: string; href: string | null } | null;
}) {
  const { soon, open, done } = board;
  const next = soon[0];

  if (locked) {
    return (
      <Card className="hm-exams quiet" label="Exams">
        <h2>Exams</h2>
        {locked.href ? <PlanEmblem plan="plus" size={116} /> : null}
        <p>{locked.text}</p>
        {locked.href ? <Link href={locked.href} className="hm-btn">See plans</Link> : null}
      </Card>
    );
  }
  if (!next && !open.length && !done.length) {
    return (
      <Card className="hm-exams quiet" label="Exams">
        <h2>Exams</h2>
        <p>No exam is planned yet. It shows here with its date as soon as your teacher adds one.</p>
      </Card>
    );
  }

  const days = next ? daysBetween(now, new Date(next.opensAt!)) : 0;
  const rows = [
    ...open.map(({ exam, started }) => (
      <Row key={exam.id} title={exam.title} detail={exam.closesAt ? `Start by ${when(exam.closesAt)}` : about(exam)}>
        <Link href={`/student/take-exam/${exam.id}`} className="hm-btn soft">{started ? "Continue" : "Start"}</Link>
      </Row>
    )),
    ...done.map(({ exam, result }) => (
      <Row key={exam.id} title={exam.title} detail="Finished">
        <Link href="/student/results" className="hm-mark" aria-label={`Result: ${result}`}>{result}</Link>
      </Row>
    )),
  ].slice(0, next ? 2 : 3);

  return (
    <Card className="hm-exams" label="Exams">
      <h2><Link href="/student/upcoming-exams">Exams</Link></h2>
      <div className="hm-next">
        {next ? (
          <>
            <div className="hm-big">
              {days ? <>{days}<span>{days === 1 ? "day to go" : "days to go"}</span></> : "Today"}
            </div>
            <h3>{next.title}</h3>
            <div>
              <p>
                {when(next.opensAt!)}
                <br />
                {about(next)}
              </p>
              <Link href={prepareHref(next)} className="hm-btn">Prepare</Link>
            </div>
          </>
        ) : open.length ? (
          <div className="hm-big">{open.length}<span>open now</span></div>
        ) : (
          <div className="hm-big">{done.length}<span>finished</span></div>
        )}
      </div>
      {rows.length ? <ul>{rows}</ul> : null}
    </Card>
  );
}
