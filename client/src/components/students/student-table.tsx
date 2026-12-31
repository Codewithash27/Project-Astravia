import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { BookOpen, CalendarDays, ClipboardCheck, IndianRupee, Mail, Phone, Trash2, Users, X } from "lucide-react";
import { CourseCover } from "@/components/courses/course-cover";
import { Person } from "@/components/dashboard/person";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { TablePager } from "@/components/ui/table-pager";
import { useRowsThatFit } from "@/hooks/use-rows-that-fit";
import { cn } from "@/lib/utils";
import { plans, type PlanId } from "@shared/plans";

type Course = { id: number; title: string; cover: string | null; progress: number; start: string };
export type StudentRow = {
  id: number;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  mobile: string;
  photo: string | null;
  courses: Course[];
  plan: { id: PlanId; until: string | null } | null;
  batches: string[];
  paid: number;
  lastExam: { title: string; result: string } | null;
};

export const nameOf = (s: StudentRow) => `${s.firstName} ${s.lastName}`.trim();
const shortDay = (d: string) => {
  const date = new Date(d);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: date.getFullYear() === new Date().getFullYear() || +date > Date.now() ? undefined : "numeric" });
};
const planName = (id: PlanId) => plans.find((p) => p.id === id)!.label;

export function Segments({ percent, parts }: { percent: number; parts: number }) {
  return (
    <span className="hm-segs" style={{ gridTemplateColumns: `repeat(${parts}, 1fr)` }} aria-hidden>
      {Array.from({ length: parts }, (_, i) => <i key={i} className={i < Math.round((percent / 100) * parts) ? "first" : undefined} />)}
    </span>
  );
}

/** Rows on one page. The stylesheet shares the height of the card between this many. */
export function StudentTable({ rows, selected, onPick, onCourses, onDelete }: {
  rows: StudentRow[];
  selected: StudentRow | undefined;
  onPick: (s: StudentRow) => void;
  onCourses: (s: StudentRow) => void;
  onDelete: (s: StudentRow) => void;
}) {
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
            <th scope="col">Student</th>
            <th scope="col">Course</th>
            <th scope="col">Progress</th>
            <th scope="col">Plan</th>
            <th scope="col" className="tp-act"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(from, from + size).map((s) => {
            const [course, second] = s.courses;
            const name = nameOf(s);
            return (
              <tr key={s.id} className={cn(s === selected && "on")} onClick={(e) => !(e.target as HTMLElement).closest(".tp-act") && onPick(s)}>
                <td>
                  <button type="button" className="tp-cell" aria-pressed={s === selected}>
                    <span className={`ha-face c${s.id % 4}`}><Person name={name} photo={s.photo} /></span>
                    <span><span>{name}</span><small>{s.email}</small></span>
                  </button>
                </td>
                <td className="tp-course">
                  {course ? (
                    <div className="tp-cell">
                      <CourseCover course={{ id: course.id, thumbnail: course.cover }} />
                      <span title={course.title}><span>{course.title}</span><small className={second && "tp-also"}>{second ? (s.courses.length > 2 ? `and ${s.courses.length - 1} more` : `and ${second.title}`) : "1 course"}</small></span>
                    </div>
                  ) : (
                    <small>No course yet</small>
                  )}
                </td>
                <td>{course ? <div className="tp-cell tp-prog"><Segments percent={course.progress} parts={11} />{course.progress}%</div> : null}</td>
                <td>
                  {s.plan ? (
                    <div className="tp-cell">
                      <PlanEmblem plan={s.plan.id} size={36} />
                      <span><span>{planName(s.plan.id)}</span><small>{s.plan.until ? `until ${shortDay(s.plan.until)}` : s.plan.id === "basic" ? "with the course" : "from the institute"}</small></span>
                    </div>
                  ) : null}
                </td>
                {/* Only where the card beside the table, which has the same two, does not fit. */}
                <td className="tp-act">
                  <ActionTooltip label="Courses" className="course-tip">
                    <button type="button" aria-label={`Change courses of ${name}`} onClick={() => onCourses(s)}><BookOpen aria-hidden /></button>
                  </ActionTooltip>
                  <ActionTooltip label="Delete" className="course-tip">
                    <button type="button" aria-label={`Delete ${name}`} onClick={() => onDelete(s)}><Trash2 aria-hidden /></button>
                  </ActionTooltip>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    <TablePager page={page} pageCount={last} pageSize={size} total={rows.length} noun={rows.length === 1 ? "student" : "students"} onPage={go} always />
    </>
  );
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <li>
      <span className="tp-ic">{icon}</span>
      <div><small>{label}</small>{children}</div>
    </li>
  );
}

/** What the table has no room for, about the row that is picked. */
export function StudentSide({ student: s, onClose, onCourses, onDelete }: { student: StudentRow; onClose: () => void; onCourses: () => void; onDelete: () => void }) {
  const [only, ...others] = s.courses;
  return (
    <section className="hm-card bt-side tp-side" aria-label={nameOf(s)}>
      <div className="bt-hd k1">
        <Person name={nameOf(s)} photo={s.photo} />
        {s.plan ? <span className="tp-badge"><PlanEmblem plan={s.plan.id} size={54} />{planName(s.plan.id)}</span> : null}
        <h2>{nameOf(s)}</h2>
        <button type="button" className="bt-x" aria-label="Close" title="Close" onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className="bt-in">
        <ul>
          {others.length
            ? s.courses.map((c) => (
                <li key={c.id} className="tp-course">
                  <CourseCover course={{ id: c.id, thumbnail: c.cover }} />
                  <div><small>{c.progress >= 100 ? "Finished" : `${c.progress}% done`}, started {shortDay(c.start)}</small>{c.title}</div>
                </li>
              ))
            : only ? <Fact icon={<CalendarDays aria-hidden />} label="Course started">{shortDay(only.start)}</Fact> : null}
          <Fact icon={<Users aria-hidden />} label="Batch">{s.batches.join(" and ") || "None"}</Fact>
          <Fact icon={<ClipboardCheck aria-hidden />} label="Last exam">{s.lastExam ? `${s.lastExam.title}, ${s.lastExam.result}` : "None yet"}</Fact>
          <Fact icon={<IndianRupee aria-hidden />} label="Paid so far">{s.paid ? `₹${s.paid.toLocaleString("en-IN")}` : "Nothing online"}</Fact>
          <Fact icon={<Mail aria-hidden />} label="Email"><a href={`mailto:${s.email}`}>{s.email.split("@")[0]}<wbr />@{s.email.split("@")[1]}</a></Fact>
          {s.mobile ? <Fact icon={<Phone aria-hidden />} label="Mobile"><a href={`tel:${s.mobile}`}>{s.mobile}</a></Fact> : null}
        </ul>
      </div>
      <div className="bt-end">
        <Link href={`/admin/students/${s.id}`} className="hm-btn">Open profile</Link>
        <button type="button" className="tp-mail" aria-label={`Change courses of ${nameOf(s)}`} title="Change courses" onClick={onCourses}><BookOpen aria-hidden /></button>
        <button type="button" className="tp-mail" aria-label={`Delete ${nameOf(s)}`} title="Delete student" onClick={onDelete}><Trash2 aria-hidden /></button>
      </div>
    </section>
  );
}
