import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, X } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { LoadFailed, PageHead, PageNote } from "@/components/dashboard/page-parts";
import { UpgradeHint } from "@/components/shop/upgrade-hint";
import { CourseCover } from "@/components/courses/library/course-cover";
import { TickRing } from "@/components/dashboard/TickRing";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";

type Question = { key: string; quiz: string; text: string; options: { id: number; text: string }[]; rightId: number; missed: boolean };
type PracticeCourse = { id: number; title: string; cover: string | null; locked: boolean; untaken: number; questions: Question[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Answer = { q: Question; picked: number };
const text = (q: Question, id: number) => q.options.find((o) => o.id === id)?.text;

/** One round: pick an option, see at once whether it was right, move on. Nothing is saved. */
function Round({ course, questions, onAgain, onDone }: { course: string; questions: Question[]; onAgain: (q: Question[]) => void; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const q = questions[at];
  const wrong = answers.filter((a) => a.picked !== a.q.rightId);
  const right = answers.length - wrong.length;

  if (!q) {
    return (
      <div className="cq-grid end">
        <section className="dsh-card prc-end">
          <TickRing
            value={Math.round((right / questions.length) * 100)}
            size={210}
            figure={`${right}/${questions.length}`}
            caption={wrong.length ? "right" : "all right"}
            label="Score"
          />
          <p>{course}</p>
          <div className="prc-actions">
            {wrong.length ? (
              <button type="button" className="tex-btn lime" onClick={() => onAgain(wrong.map((a) => a.q))}>
                Practise {plural(wrong.length, "missed question")}
              </button>
            ) : null}
            <button type="button" className={cn("tex-btn", wrong.length ? "ghost" : "lime")} onClick={onDone}>
              Finish
            </button>
          </div>
        </section>
        <section className="dsh-card">
          <h2>{wrong.length ? "What to look at again" : "Your answers"}</h2>
          <ul className="prc-review">
            {(wrong.length ? wrong : answers).map(({ q: x, picked }) => (
              <li key={x.key}>
                <strong>{x.text}</strong>
                {picked !== x.rightId ? <p className="no">You picked: {text(x, picked)}</p> : null}
                <p className="ok">Answer: {text(x, x.rightId)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  const picked = answers[at]?.picked ?? null;
  const letter = String.fromCharCode(65 + q.options.findIndex((o) => o.id === q.rightId));

  return (
    <div className="cq-grid round">
      <section className="dsh-card prc-round" key={q.key}>
        <span className="res-muted">{q.quiz}</span>
        <h2 className="prc-q">{q.text}</h2>
        <div className="tex-options">
          {q.options.map((o, i) => {
            const state = picked === null ? "" : o.id === q.rightId ? "right" : o.id === picked ? "wrong" : "";
            return (
              <button
                key={o.id}
                type="button"
                className={cn("tex-option prc-option", state)}
                disabled={picked !== null}
                onClick={() => setAnswers((list) => [...list, { q, picked: o.id }])}
              >
                <span className="tex-letter" aria-hidden>
                  {state === "right" ? <Check size={18} /> : state === "wrong" ? <X size={18} /> : String.fromCharCode(65 + i)}
                </span>
                <span className="tex-option-text">{o.text}</span>
              </button>
            );
          })}
        </div>
        <div className="prc-foot">
          <p role="status" className={cn(picked !== null && (picked === q.rightId ? "ok" : "no"))}>
            {picked === null ? "" : picked === q.rightId ? "Correct" : `Not this one. The answer is ${letter}.`}
          </p>
          {picked !== null ? (
            <button type="button" className="tex-btn lime" autoFocus onClick={() => setAt(at + 1)}>
              {at + 1 === questions.length ? "See score" : "Next"}
            </button>
          ) : null}
        </div>
      </section>
      <aside className="dsh-card prc-side cq-side">
        <p>
          <span>
            Question <b>{at + 1}</b> of {questions.length}
          </span>
          <span>
            <b>{right}</b> right
          </span>
        </p>
        <ol className="prc-map" aria-hidden>
          {questions.map((x, i) => {
            const a = answers[i];
            return (
              <li key={x.key} className={cn(a ? (a.picked === x.rightId ? "right" : "wrong") : i === at && "now")}>
                {i + 1}
              </li>
            );
          })}
        </ol>
        <button type="button" className="tex-btn ghost sm" onClick={onDone}>
          Stop practice
        </button>
      </aside>
    </div>
  );
}

const SHORT = 6;

/** The real questions of one course, missed ones first, so it is clear what there is to practise. */
function CourseSheet({ course: c, index, start }: { course: PracticeCourse; index: number; start: (course: string, q: Question[]) => void }) {
  const [all, setAll] = useState(false);
  const missed = c.questions.filter((q) => q.missed);
  const sorted = [...missed, ...c.questions.filter((q) => !q.missed)];
  return (
    <section className="desk prc-sheet">
      <div className="prc-about">
        <CourseCover pattern={index} thumbnail={getProfilePhotoSrc(c.cover)} />
        <h2>{c.title}</h2>
        <p>
          <b>{c.questions.length - missed.length}</b> of {plural(c.questions.length, "question")} right in your last try
        </p>
        <div className="prc-actions">
          {missed.length ? (
            <button type="button" className="tex-btn lime" onClick={() => start(c.title, missed)}>
              Practise {plural(missed.length, "mistake")}
            </button>
          ) : null}
          <button type="button" className={cn("tex-btn", missed.length ? "ghost" : "lime")} onClick={() => start(c.title, c.questions)}>
            {missed.length ? "All questions" : "Practise again"}
          </button>
        </div>
      </div>
      <ul className="prc-list" aria-label={`Questions in ${c.title}`}>
        {(all ? sorted : sorted.slice(0, SHORT)).map((q) => (
          <li key={q.key}>
            <button type="button" onClick={() => start(c.title, [q])}>
              <span className={cn("prc-tick", q.missed ? "no" : "ok")}>
                {q.missed ? <X size={15} aria-hidden /> : <Check size={15} aria-hidden />}
                <span className="sr-only">{q.missed ? "Missed: " : "Right: "}</span>
              </span>
              <span>
                {q.text}
                <small>{q.quiz}</small>
              </span>
              <ArrowRight size={17} aria-hidden />
            </button>
          </li>
        ))}
        {!all && sorted.length > SHORT ? (
          <li>
            <button type="button" className="more" onClick={() => setAll(true)}>
              Show all {sorted.length} questions
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

export default function StudentPractice() {
  const { data: courses, isError, refetch } = useQuery<PracticeCourse[]>({ queryKey: ["/api/practice"], staleTime: 0 });
  const [round, setRound] = useState<{ id: number; course: string; questions: Question[] } | null>(null);
  const start = (course: string, questions: Question[]) => setRound({ id: Date.now(), course, questions: shuffle(questions) });

  const ready = courses?.filter((c) => c.questions.length > 0) ?? [];
  const locked = courses?.filter((c) => c.locked) ?? [];
  const waiting = courses?.filter((c) => c.questions.length === 0 && c.untaken > 0) ?? [];

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead crumb="Learning / Practice" title="Practice test">
          {!round && ready.length > 0 ? (<p className="fact-line">Pick any question, or run through your mistakes. Practice never changes your results.</p>) : null}
        </PageHead>
        {round ? (
          <div className="cq">
            <Round
              key={round.id}
              course={round.course}
              questions={round.questions}
              onAgain={(q) => start(round.course, q)}
              onDone={() => setRound(null)}
            />
          </div>
        ) : isError && !courses ? (
          <LoadFailed what="practice questions" retry={() => refetch()} />
        ) : !courses ? (
          <DashSkeleton />
        ) : locked.length > 0 && locked.length === courses.length ? (
          <PageNote
            title="Not in your plan yet"
            text={<>It lets you go over the questions you got wrong in lesson quizzes. <UpgradeHint feature="practice" /></>}
          />
        ) : ready.length === 0 ? (
          <PageNote
            title="Take a quiz first"
            text="Practice uses questions from quizzes you have already taken, so finish one in your course and come back."
          >
            <Link href="/student/my-courses" className="tex-btn lime">
              Go to my courses
            </Link>
          </PageNote>
        ) : (
          <>
            <div className="cq prc-sheets">
              {ready.map((c, i) => (
                <CourseSheet key={c.id} course={c} index={i} start={start} />
              ))}
              {waiting.map((c) => (
                <p key={c.id} className="prc-later">
                  <span>
                    <b>{c.title}</b> opens for practice after you take one of its quizzes.
                  </span>
                  <Link href={`/student/my-courses/${c.id}`}>Open course</Link>
                </p>
              ))}
              {locked.length ? (
                <p className="prc-later">
                  <span>Practice test isn't in your plan for {locked.map((c) => c.title).join(", ")}.</span>
                </p>
              ) : null}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
