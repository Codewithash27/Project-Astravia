import { useState } from "react";
import { RotateCcw, Trash2, X } from "lucide-react";
import { CourseCover, courseTone } from "@/components/courses/course-cover";
import { Person } from "@/components/dashboard/person";
import { TablePager } from "@/components/ui/table-pager";
import { useRowsThatFit } from "@/hooks/use-rows-that-fit";
import { cn } from "@/lib/utils";
import { examPhase } from "@shared/exam-window";

type Student = { id: number; name: string; photo: string | null; state: "none" | "started" | "waiting" | "marked"; score: number | null; of: number | null };
export type ExamRow = {
  id: number;
  title: string;
  description: string;
  courseId: number;
  acceptingResponses: boolean | null;
  duration: number;
  batchId: number | null;
  examType: string;
  opensAt: string | null;
  closesAt: string | null;
  course: { id: number; title: string; thumbnail: string | null } | null;
  students: Student[];
};
export type ExamState = "live" | "scheduled" | "closed";

const LABEL: Record<ExamState, string> = { live: "Live", scheduled: "Scheduled", closed: "Closed" };
const isShown = (e: ExamRow) => e.acceptingResponses !== false;
export function stateOf(e: ExamRow, now: number): ExamState {
  const phase = examPhase(e, now);
  if (!isShown(e) || phase === "over") return "closed";
  return phase === "soon" ? "scheduled" : "live";
}

const day = (d: string) => {
  const date = new Date(d);
  // The year only when it could be mistaken: more than half a year away.
  const far = Math.abs(+date - Date.now()) > 183 * 864e5;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: far ? "numeric" : undefined });
};
const hour = (d: string) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const percent = (s: Student) => (s.state === "marked" && s.of ? Math.round((s.score! / s.of) * 100) : null);
/** Best first, then those who wait for their marks, then the others. */
const ranked = (e: ExamRow) => {
  const order = (s: Student) => percent(s) ?? { none: -3, started: -2, waiting: -1, marked: -1 }[s.state];
  return [...e.students].sort((a, b) => order(b) - order(a));
};
function results(e: ExamRow) {
  const all = ranked(e);
  const took = all.filter((s) => s.state === "marked" || s.state === "waiting");
  const marks = took.flatMap((s) => percent(s) ?? []);
  return { all, took, waiting: took.length - marks.length, average: marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : null };
}

const Face = ({ student: s }: { student: Student }) => <span className={`ha-face c${s.id % 4}`}><Person name={s.name} photo={s.photo} /></span>;

function TakenBy({ took, waiting, of }: { took: Student[]; waiting: number; of: number }) {
  const shown = took.length > 4 ? 3 : 4;
  return (
    <span className="ex-who">
      <span className="ex-faces" aria-hidden>
        {took.slice(0, shown).map((s) => <span key={s.id} title={percent(s) === null ? s.name : `${s.name}, ${percent(s)}%`}><Face student={s} /></span>)}
        {took.length > shown ? <i>+{took.length - shown}</i> : null}
      </span>
      <span>{took.length} of {of}{waiting ? <small>{waiting} to check</small> : null}</span>
    </span>
  );
}

export function Ring({ value }: { value: number }) {
  return (
    <span className="ex-ring">
      <svg viewBox="0 0 52 52" aria-hidden>
        <circle className="bg" cx="26" cy="26" r="22.5" />
        {value ? <circle className="fg" cx="26" cy="26" r="22.5" pathLength="100" strokeDasharray={`${value} 100`} /> : null}
      </svg>
      {value}%
    </span>
  );
}

export function ExamTable({ rows, now, selected, onPick }: { rows: ExamRow[]; now: number; selected: ExamRow | undefined; onPick: (e: ExamRow) => void }) {
  const [at, setAt] = useState(1);
  const { scroll, rows: size, style } = useRowsThatFit();
  const last = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(at, last);
  const from = (page - 1) * size;
  const go = (to: number) => {
    setAt(to);
    scroll.current?.scrollTo(0, 0);
  };
  return (
    <>
      <div className="tp-scroll" ref={scroll} style={style}>
        <table className="tp-table">
          <thead>
            <tr>
              <th scope="col">Exam</th>
              <th scope="col" className="ex-by">Taken by</th>
              <th scope="col">Average</th>
              <th scope="col" className="ex-time">Time</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(from, from + size).map((e) => {
              const state = stateOf(e, now);
              const { took, waiting, average } = results(e);
              return (
                <tr key={e.id} className={cn(e === selected && "on")} onClick={() => onPick(e)}>
                  <td className="tp-course">
                    <button type="button" className="tp-cell" aria-pressed={e === selected}>
                      <CourseCover course={e.course ?? { id: e.courseId, thumbnail: null }} />
                      <span title={e.title}><b>{e.title}</b><small>{e.course?.title ?? "Course removed"}</small></span>
                    </button>
                  </td>
                  <td className="ex-by">
                    {took.length ? <TakenBy took={took} waiting={waiting} of={e.students.length} /> : <span className="ex-no">{state === "scheduled" ? `Opens ${day(e.opensAt!)}, ${hour(e.opensAt!)}` : "Nobody yet"}</span>}
                  </td>
                  <td className="ex-avg">{average === null ? null : <Ring value={average} />}</td>
                  <td className="ex-time">{e.duration} min<small>{e.examType === "mcq" ? "MCQ" : "Written"}</small></td>
                  <td className="ex-state"><span className={cn("ex-chip", state)}>{LABEL[state]}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePager page={page} pageCount={last} pageSize={size} total={rows.length} noun={rows.length === 1 ? "exam" : "exams"} onPage={go} always />
    </>
  );
}

/** The exam that is picked: who took it, who is left, and what can be done with it. */
export function ExamSide({ exam: e, now, saving, onClose, onShow, onEdit, onRetake, onDelete }: {
  exam: ExamRow;
  now: number;
  saving: boolean;
  onClose: () => void;
  onShow: (show: boolean) => void;
  onEdit: () => void;
  onRetake: () => void;
  onDelete: () => void;
}) {
  const { all, took, average, waiting } = results(e);
  const left = all.filter((s) => !took.includes(s));
  const phase = examPhase(e, now);
  const soon = average === null && !waiting && phase === "soon";
  return (
    <section className="hm-card bt-side tp-side ex-box" aria-label={e.title}>
      <div className={cn("bt-hd", `k${courseTone(e.course ?? { id: e.courseId, thumbnail: null })}`, average === null && "none")}>
        <h2>{e.title}</h2>
        <b>{average !== null ? `${average}%` : waiting ? `${waiting} to check` : soon ? `Opens ${day(e.opensAt!)}` : "Nobody has taken it yet"}</b>
        {average !== null ? <p>average score</p> : soon ? <p>at {hour(e.opensAt!)}</p> : null}
        <button type="button" className="bt-x" aria-label="Close" title="Close" onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className="bt-in" tabIndex={0} role="group" aria-label="Students and details">
        {took.length ? (
          <>
            <h3>Taken<span>{took.length}</span></h3>
            <ul>
              {took.map((s) => (
                <li key={s.id}>
                  <Face student={s} />
                  <div><p><span>{s.name}</span>{percent(s) === null ? <b className="no">To check</b> : <b>{percent(s)}% <em>{s.score}/{s.of}</em></b>}</p>{percent(s) === null ? null : <span className="ex-bar" aria-hidden><i style={{ width: `${percent(s)}%` }} /></span>}</div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {left.length ? (
          <>
            <h3>Not taken yet<span>{left.length}</span></h3>
            <ul className="ex-left">
              {left.map((s) => <li key={s.id}><Face student={s} /><span>{s.name}{s.state === "started" ? <small>Started</small> : null}</span></li>)}
            </ul>
          </>
        ) : null}
        {all.length ? null : <p className="ex-empty">Nobody is in this course yet.</p>}
        <dl>
          <div><dt>Time</dt><dd>{e.duration} min</dd></div>
          <div><dt>Type</dt><dd>{e.examType === "mcq" ? "MCQ, marked by itself" : "Written, marked by you"}</dd></div>
          {e.closesAt ? <div><dt>{phase === "over" ? "Closed" : "Closes"}</dt><dd>{day(e.closesAt)}, {hour(e.closesAt)}</dd></div> : null}
        </dl>
      </div>
      <div className="ex-show">
        <span id="ex-show">Students can see it</span>
        <button type="button" role="switch" aria-checked={isShown(e)} aria-labelledby="ex-show" disabled={saving} onClick={() => onShow(!isShown(e))} />
      </div>
      <div className="bt-end">
        <button type="button" className="hm-btn" onClick={onEdit}>Edit exam</button>
        <button type="button" className="tp-mail" aria-label="Allow a retake" title="Allow a retake" onClick={onRetake}><RotateCcw aria-hidden /></button>
        <button type="button" className="tp-mail" aria-label="Delete exam" title="Delete exam" onClick={onDelete}><Trash2 aria-hidden /></button>
      </div>
    </section>
  );
}
