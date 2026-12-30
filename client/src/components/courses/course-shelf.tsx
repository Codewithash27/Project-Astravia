import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowUpRight, Trash2, UserPlus, X } from "lucide-react";
import { CourseCover, courseTone } from "@/components/courses/course-cover";
import { Person } from "@/components/dashboard/person";
import { Card, plural } from "@/components/dashboard/student-cards";
import { Segments } from "@/components/students/student-table";
import { cn } from "@/lib/utils";

export type CourseRow = {
  id: number;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  duration: number;
  thumbnail: string | null;
  teacher: string | null;
  average: number | null;
  modules: { id: number; title: string; progress: number }[];
  students: { id: number; name: string; photo: string | null; progress: number }[];
};

const plain = (html: string) => new DOMParser().parseFromString(html.replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, " $&"), "text/html").body.textContent!.replace(/\s+/g, " ").trim();

export function CourseTile({ course: c, open, onPick }: { course: CourseRow; open: boolean; onPick: () => void }) {
  return (
    <button type="button" className="hm-card co-c" data-course={c.id} aria-pressed={open} onClick={onPick}>
      <CourseCover course={c} />
      <span className="co-t">
        <b title={c.title}>{c.title}</b>
        <span className="co-f">
          <span><span className="lv">{c.difficulty}, </span>{c.students.length ? plural(c.students.length, "student") : "no students"}</span>
          {c.average === null ? null : <span>{c.average}%</span>}
        </span>
      </span>
    </button>
  );
}

const Tool = ({ label, onClick, children, className }: { label: string; onClick: () => void; children: ReactNode; className?: string }) => (
  <button type="button" className={cn("tp-mail", className)} aria-label={label} title={label} onClick={onClick}>{children}</button>
);

/** The rest are one click away, on the progress page. */
const SHOWN = 5;

/** Everything about the course that is open. */
export function CourseSide({ course: c, onClose, onEdit, onStudents, onDelete }: { course: CourseRow; onClose: () => void; onEdit: () => void; onStudents: () => void; onDelete: () => void }) {
  const about = plain(c.description);
  const by = [c.duration ? plural(c.duration, "week") : "", c.teacher ? `by ${c.teacher}` : ""].filter(Boolean).join(", ");
  return (
    <aside className="co-side" key={c.id} aria-label={c.title}>
      <div className={cn("hm-card co-id", `k${courseTone(c)}`)}>
        <Tool label="Close" className="x" onClick={onClose}><X aria-hidden /></Tool>
        <h2>{c.title}</h2>
        {about ? <p className="co-about">{about}</p> : null}
        {by ? <p>{by}</p> : null}
        <div className="co-act">
          <button type="button" className="tp-open" onClick={onEdit}>Edit course</button>
          <Tool label="Add or remove students" onClick={onStudents}><UserPlus aria-hidden /></Tool>
          <Tool label="Delete course" onClick={onDelete}><Trash2 aria-hidden /></Tool>
        </div>
      </div>
      <Card className="co-b" label="Modules and students">
        <header><h2>Modules</h2></header>
        {c.modules.length ? (
          <ul>
            {c.modules.map((m) => (
              <li key={m.id}>
                <p><span>{m.title}</span><span>{m.progress}%</span></p>
                <Segments percent={m.progress} parts={20} />
              </li>
            ))}
          </ul>
        ) : (
          <p>No modules yet</p>
        )}
        <header>
          <h2>Students</h2>
          {c.students.length ? <Link href={`/admin/courses/${c.id}/progress`} aria-label="Open full progress" title="Open full progress"><ArrowUpRight aria-hidden /></Link> : null}
        </header>
        {c.students.length ? (
          <ul>
            {c.students.slice(0, SHOWN).map((s) => (
              <li key={s.id} className="who">
                <span className={`ha-face c${s.id % 4}`}><Person name={s.name} photo={s.photo} /></span>
                <p><span>{s.name}</span><span>{s.progress >= 100 ? "Finished" : `${s.progress}%`}</span></p>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p>Nobody has this course yet</p>
            <button type="button" className="hm-btn" onClick={onStudents}>Add students</button>
          </>
        )}
      </Card>
    </aside>
  );
}
