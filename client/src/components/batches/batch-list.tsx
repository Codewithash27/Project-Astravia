import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { format } from "date-fns";
import { Pencil, Trash2, UserPlus, X } from "lucide-react";
import type { SavedFeatures } from "@shared/plans";
import { planLabel } from "@shared/plans";
import { courseTone } from "@/components/courses/course-cover";
import { Person } from "@/components/dashboard/person";
import { Ring } from "@/components/exams/exam-table";
import { Segments } from "@/components/students/student-table";
import { TablePager } from "@/components/ui/table-pager";
import { useRowsThatFit } from "@/hooks/use-rows-that-fit";
import { cn } from "@/lib/utils";

export type BatchRow = {
  id: number;
  name: string;
  batchCode: string;
  courseId: number;
  courseIds: number[];
  trainerId: number;
  startDate: string;
  endDate: string | null;
  batchTime: string;
  description: string | null;
  features: SavedFeatures;
  isActive: boolean;
  courses: { id: number; title: string; thumbnail: string | null }[];
  teacher: string | null;
  students: { id: number; name: string; photo: string | null; progress: number }[];
};

const day = (date: string) => format(new Date(`${date}T00:00`), "d MMM yyyy");
const today = () => format(new Date(), "yyyy-MM-dd");
const toneOf = (b: BatchRow) => `k${b.courses[0] ? courseTone(b.courses[0]) : b.id % 4}`;

/** "09:00 AM" as its two parts. The time is typed by hand, so anything else is shown as it was written. */
function clock(time: string): [string, string?] {
  const m = /^\s*0?(\d{1,2}[:.]\d{2})\s*([ap]m)\s*$/i.exec(time);
  return m ? [m[1].replace(".", ":"), m[2].toUpperCase()] : [time.trim()];
}
const minutes = (time: string) => {
  const m = /(\d{1,2})[:.](\d{2})\s*([ap]m)?/i.exec(time);
  if (!m) return Infinity;
  return (m[3] ? (Number(m[1]) % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0) : Number(m[1])) * 60 + Number(m[2]);
};

/** Running batches first, each day's earliest on top. */
export const byTime = (a: BatchRow, b: BatchRow) => Number(b.isActive) - Number(a.isActive) || minutes(a.batchTime) - minutes(b.batchTime) || a.id - b.id;

const Face = ({ student: s }: { student: BatchRow["students"][number] }) => (
  <span className={`ha-face c${s.id % 4}`}><Person name={s.name} photo={s.photo} /></span>
);

const average = (b: BatchRow) => (b.students.length ? Math.round(b.students.reduce((sum, s) => sum + s.progress, 0) / b.students.length) : null);

export function BatchTable({ rows, selected, onPick }: { rows: BatchRow[]; selected: BatchRow | undefined; onPick: (b: BatchRow) => void }) {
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
              <th scope="col">Batch</th>
              <th scope="col" className="bc-course">Course</th>
              <th scope="col">Students</th>
              <th scope="col">Progress</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(from, from + size).map((b) => {
              const over = !b.isActive && b.endDate && b.endDate < today();
              const [big, small] = over ? [format(new Date(`${b.endDate}T00:00`), "d MMM"), "Ended"] : clock(b.batchTime);
              const [course, ...more] = b.courses;
              const shown = b.students.length > 4 ? 3 : 4;
              const progress = average(b);
              return (
                <tr key={b.id} className={cn(b === selected && "on", !b.isActive && "off")} onClick={() => onPick(b)}>
                  <td className="bc-name">
                    <button type="button" className="tp-cell" aria-pressed={b === selected}>
                      <span className={cn("bt-t", toneOf(b), !small && "text")}><b>{big}</b>{small ? <span>{small}</span> : null}</span>
                      <span title={b.name}><b>{b.name}</b><small>{b.teacher}</small></span>
                    </button>
                  </td>
                  <td className="tp-course bc-course">
                    {course ? (
                      <div className="tp-cell">
                        <span title={b.courses.map((c) => c.title).join(", ")}><span>{course.title}</span>{more.length ? <small>and {more.length} more</small> : null}</span>
                      </div>
                    ) : <span className="ex-no">Not set</span>}
                  </td>
                  <td className="ex-by">
                    {b.students.length ? (
                      <span className="ex-who">
                        <span className="ex-faces" aria-hidden>
                          {b.students.slice(0, shown).map((s) => <span key={s.id} title={s.name}><Face student={s} /></span>)}
                          {b.students.length > shown ? <i>+{b.students.length - shown}</i> : null}
                        </span>
                        <span>{b.students.length}<span className="sr-only"> {b.students.length === 1 ? "student" : "students"}</span></span>
                      </span>
                    ) : <span className="ex-no">Nobody yet</span>}
                  </td>
                  <td className="ex-avg">{progress === null ? null : <Ring value={progress} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePager page={page} pageCount={last} pageSize={size} total={rows.length} noun={rows.length === 1 ? "batch" : "batches"} onPage={go} always />
    </>
  );
}

const Tool = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="tp-mail" aria-label={label} title={label} onClick={onClick}>{children}</button>
);

/** The rest are one click away, on the batch's own page. */
const SHOWN = 5;

/** Everything about the batch that is open. */
export function BatchSide({ batch: b, onClose, onEdit, onStudents, onDelete }: { batch: BatchRow; onClose: () => void; onEdit: () => void; onStudents: () => void; onDelete: () => void }) {
  const facts: [string, string][] = [
    [b.courses.length > 1 ? "Courses" : "Course", b.courses.map((c) => c.title).join(", ") || "Not set"],
    [b.startDate > today() ? "Starts" : "Started", day(b.startDate)],
    [b.endDate && b.endDate < today() ? "Ended" : "Ends", b.endDate ? day(b.endDate) : "Not set"],
    ["Plan", planLabel(b.features)],
    ["Batch code", b.batchCode],
  ];
  return (
    <section className="hm-card bt-side tp-side" aria-label={b.name}>
      <div className={cn("bt-hd", toneOf(b), !b.students.length && "none")}>
        <h2>{b.name}</h2>
        {b.students.length ? (
          <>
            <b>{average(b)}%</b>
            <p>average progress</p>
          </>
        ) : (
          <>
            <b>Nobody has joined yet</b>
            <button type="button" className="hm-btn" onClick={onStudents}>Add students</button>
          </>
        )}
        <button type="button" className="bt-x" aria-label="Close" title="Close" onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className="bt-in">
        {b.students.length ? (
          <ul>
            {b.students.slice(0, SHOWN).map((s) => (
              <li key={s.id}>
                <Face student={s} />
                <div>
                  <p><span>{s.name}</span><b>{s.progress >= 100 ? "Finished" : `${s.progress}%`}</b></p>
                  <Segments percent={s.progress} parts={16} />
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
      <div className="bt-end">
        <Link href={`/admin/batches/${b.id}`} className="hm-btn">Open batch</Link>
        <Tool label="Add students" onClick={onStudents}><UserPlus aria-hidden /></Tool>
        <Tool label="Edit batch" onClick={onEdit}><Pencil aria-hidden /></Tool>
        <Tool label="Delete batch" onClick={onDelete}><Trash2 aria-hidden /></Tool>
      </div>
    </section>
  );
}
