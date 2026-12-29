import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Flag, Pencil, Trash2 } from "lucide-react";
import { CourseCover } from "@/components/courses/library/course-cover";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { LoadFailed, PageHead, PageNote } from "@/components/dashboard/page-parts";
import { UpgradeHint } from "@/components/shop/upgrade-hint";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { PanelDialog } from "@/components/ui/panel-dialog";
import { useNow } from "@/hooks/use-now";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";
import { dayKey, fromKey, planDays, studyDays, type PlanDay, type PlanLesson } from "@shared/study-plan";

type Plan = { targetDate: string; days: number[] };
type PlanCourse = { id: number; title: string; cover: string | null; locked: boolean; total: number; left: PlanLesson[]; done: { id: number; title: string; at: number }[]; plan: Plan | null };

const KEY = "/api/study-plan";
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TYPES: Record<string, string> = { video: "Video", quiz: "Quiz", pdf: "PDF", text: "Reading" };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const longDate = (key: string) => {
  const d = fromKey(key);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year });
};
function dayName(key: string, today: string) {
  const next = fromKey(today);
  next.setDate(next.getDate() + 1);
  if (key === today) return "Today";
  if (key === dayKey(next)) return "Tomorrow";
  return `${NAMES[fromKey(key).getDay()]}, ${longDate(key)}`;
}
const addDays = (key: string, n: number) => {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

function PlanDialog({ course, today, onClose }: { course: PlanCourse; today: string; onClose: () => void }) {
  const late = !course.plan || course.plan.targetDate < today;
  const [date, setDate] = useState(late ? addDays(today, 30) : course.plan!.targetDate);
  const [days, setDays] = useState<number[]>(course.plan?.days ?? [1, 2, 3, 4, 5]);
  const [problem, setProblem] = useState<string | null>(null);

  const count = /^\d{4}-\d{2}-\d{2}$/.test(date) ? studyDays(today, date, days).length : 0;
  const perDay = count ? Math.ceil(course.left.length / count) : 0;

  const save = useMutation({
    mutationFn: () => apiRequest("PUT", `${KEY}/${course.id}`, { targetDate: date, days }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [KEY] });
      onClose();
    },
  });

  return (
    <PanelDialog
      open
      onClose={onClose}
      title={course.plan ? "Change plan" : "Plan this course"}
      description={course.title}
      action="Save plan"
      onAction={() => {
        if (count === 0) return setProblem("There is no study day before this date. Pick a later date or more days.");
        setProblem(null);
        save.mutate();
      }}
      busy={save.isPending}
      error={problem ?? save.error?.message}
    >
      <label className="pkg-field wide">
        <span>Finish by</span>
        <input type="date" required min={today} max={addDays(today, 730)} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="pkg-field wide" role="group" aria-labelledby="plan-days">
        <span id="plan-days">Study on</span>
        <div className="spl-week">
          {WEEK.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(d)}
              className={cn(days.includes(d) && "on")}
              onClick={() => setDays((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d]))}
            >
              {NAMES[d]}
            </button>
          ))}
        </div>
        <small aria-live="polite">
          {count
            ? `${plural(course.left.length, "lesson")} over ${plural(count, "study day")}, ${perDay === 1 ? "at most one a day" : `up to ${perDay} a day`}.`
            : "No study days in this time."}
        </small>
      </div>
    </PanelDialog>
  );
}

type Row = { course: PlanCourse; color: string; days: PlanDay[]; doneToday: number };
const COLORS = ["rgb(var(--c-accent))", "rgb(var(--c-cyan))", "rgb(var(--c-amber))", "rgb(var(--c-slate))", "rgb(var(--c-rose))"];
const openLesson = (courseId: number, l: PlanLesson) => `/student/my-courses/${courseId}?module=${l.moduleId}&lesson=${l.id}`;

const about = (l: PlanLesson) => [TYPES[l.contentType.toLowerCase()] ?? "Lesson", l.duration ? `${l.duration} min` : ""].filter(Boolean).join(", ");

/** What to study now, across every planned course. */
function Today({ rows, today }: { rows: Row[]; today: string }) {
  const now = rows.flatMap((r) => (r.days[0]?.day === today ? r.days[0].lessons.map((lesson) => ({ ...r, lesson })) : []));
  const done = rows.reduce((sum, r) => sum + r.doneToday, 0);
  const next = rows.flatMap((r) => r.days.filter((d) => d.day !== today).slice(0, 1)).sort((a, b) => a.day.localeCompare(b.day))[0];
  return (
    <section className="spl-today">
      <h2>{fromKey(today).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</h2>
      {now.length ? (
        <ul>
          {now.map(({ course, lesson, color }) => (
            <li key={lesson.id}>
              <Link href={openLesson(course.id, lesson)} style={{ "--c": color } as CSSProperties}>
                <small>{course.title}</small>
                <b>{lesson.title}</b>
                <span>
                  {about(lesson)} <ArrowRight size={18} aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {done ? "Done for today." : "Nothing planned for today."}
          {next ? ` Next is ${next.lessons[0].title}, ${dayName(next.day, today)}.` : ""}
        </p>
      )}
    </section>
  );
}

function CourseLine({ row, index, onEdit, onRemove }: { row: Row; index: number; onEdit: () => void; onRemove: () => void }) {
  const { course, days, color } = row;
  const { plan, left, total } = course;
  const done = total - left.length;
  const active = plan && left.length > 0;
  return (
    <li className="spl-course" style={{ "--c": active ? color : "var(--green)" } as CSSProperties}>
      <CourseCover pattern={index} thumbnail={getProfilePhotoSrc(course.cover)} />
      <div>
        <h3>{course.title}</h3>
        <span className="bar">
          <i style={{ width: `${(done / total) * 100}%` }} />
        </span>
        <p>
          {left.length === 0 ? `All ${plural(total, "lesson")} done` : `${done} of ${plural(total, "lesson")} done`}
          {active && days.length ? `, finish by ${longDate(plan.targetDate)}` : ""}
        </p>
        {left.length && !plan ? (
          <button type="button" className="tex-btn lime" onClick={onEdit}>
            Make a plan
          </button>
        ) : active && days.length === 0 ? (
          <>
            <p className="spl-late">Your finish date has no study days left.</p>
            <button type="button" className="tex-btn lime" onClick={onEdit}>
              Pick a later date
            </button>
          </>
        ) : null}
      </div>
      {active ? (
        <div className="spl-tools">
          <ActionTooltip label="Change plan">
            <button type="button" className="icon-btn" aria-label={`Change plan for ${course.title}`} onClick={onEdit}>
              <Pencil size={16} />
            </button>
          </ActionTooltip>
          <ActionTooltip label="Remove plan">
            <button type="button" className="icon-btn" aria-label={`Remove plan for ${course.title}`} onClick={onRemove}>
              <Trash2 size={16} />
            </button>
          </ActionTooltip>
        </div>
      ) : null}
    </li>
  );
}

type Entry = { key: string; title: string; course: string; color: string; href: string | null; kind: "done" | "plan" | "end" };

/** One month: finished lessons, planned lessons and finish dates. A small screen shows dots, and the picked day below. */
function Calendar({ rows, today }: { rows: Row[]; today: string }) {
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = fromKey(`${month}-01`);
  const move = (by: number) => {
    const to = dayKey(new Date(first.getFullYear(), first.getMonth() + by, 1)).slice(0, 7);
    setMonth(to);
    setPicked(to === today.slice(0, 7) ? today : `${to}-01`);
  };
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const before = (first.getDay() + 6) % 7;

  const entries = useMemo(() => {
    const map = new Map<string, Entry[]>();
    const add = (day: string, e: Entry) => map.set(day, [...(map.get(day) ?? []), e]);
    for (const { course, color, days } of rows) {
      const own = { course: course.title, color };
      for (const l of course.done) add(dayKey(new Date(l.at)), { ...own, key: `d${l.id}`, title: l.title, href: null, kind: "done" });
      for (const d of days) for (const l of d.lessons) add(d.day, { ...own, key: `p${l.id}`, title: l.title, href: openLesson(course.id, l), kind: "plan" });
      if (course.plan && course.left.length) add(course.plan.targetDate, { ...own, key: `e${course.id}`, title: `Finish ${course.title}`, href: null, kind: "end" });
    }
    return map;
  }, [rows]);
  const list = entries.get(picked) ?? [];
  const look = (e: Entry) => ({ className: cn("cal-entry", e.kind), style: { "--c": e.color } as CSSProperties });
  const mark = (e: Entry) => (e.kind === "done" ? <Check size={12} aria-label="Done" /> : e.kind === "end" ? <Flag size={12} aria-label="Finish date" /> : null);

  return (
    <section className="spl-cal" aria-label="Plan calendar">
      <div className="cal-head">
        <h2 aria-live="polite">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2>
        <div>
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={19} />
          </button>
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={19} />
          </button>
        </div>
      </div>
      <div className="cal">
        {WEEK.map((d) => (
          <span key={d} className="cal-name" aria-hidden>
            {NAMES[d]}
          </span>
        ))}
        {Array.from({ length: before }, (_, i) => (
          <span key={`b${i}`} className="cal-cell out" aria-hidden />
        ))}
        {cells.map((day, i) => {
          const own = entries.get(day) ?? [];
          return (
            <div key={day} className={cn("cal-cell", day === today && "today", day === picked && "sel")}>
              <button
                type="button"
                className="cal-pick"
                aria-label={[fromKey(day).toLocaleDateString("en-IN", { day: "numeric", month: "long" }), ...own.map((e) => (e.kind === "done" ? `${e.title}, done` : e.title))].join(", ")}
                aria-pressed={day === picked}
                aria-current={day === today ? "date" : undefined}
                onClick={() => setPicked(day)}
              >
                <b>{i + 1}</b>
              </button>
              <span className="cal-dots" aria-hidden>
                {own.slice(0, 4).map((e) => (
                  <i key={e.key} {...look(e)} />
                ))}
              </span>
              <span className="cal-entries">
                {own.slice(0, 2).map((e) =>
                  e.href ? (
                    <Link key={e.key} href={e.href} title={`${e.title}, ${e.course}`} {...look(e)}>
                      {e.title}
                    </Link>
                  ) : (
                    <span key={e.key} title={`${e.title}, ${e.course}`} {...look(e)}>
                      {mark(e)}
                      {e.title}
                    </span>
                  ),
                )}
                {own.length > 2 ? <small>{own.length - 2} more</small> : null}
              </span>
            </div>
          );
        })}
        {Array.from({ length: (7 - ((before + count) % 7)) % 7 }, (_, i) => (
          <span key={`a${i}`} className="cal-cell out" aria-hidden />
        ))}
      </div>
      {/* With room for names in the calendar, today is already spelled out twice */}
      <div className={cn("cal-day", picked === today && "now")}>
        <h3>{dayName(picked, today)}</h3>
        {list.length ? (
          <ul>
            {list.map((e) => (
              <li key={e.key} {...look(e)}>
                {mark(e)}
                {e.href ? <Link href={e.href}>{e.title}</Link> : <b>{e.title}</b>}
                {e.kind === "end" ? null : <small>{e.course}</small>}
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing on this day.</p>
        )}
      </div>
    </section>
  );
}

export default function StudentStudyPlan() {
  const { data: courses, isError, refetch } = useQuery<PlanCourse[]>({ queryKey: [KEY], staleTime: 0, refetchOnWindowFocus: true });
  const today = dayKey(new Date(useNow()));
  const [editing, setEditing] = useState<PlanCourse | null>(null);
  const [removing, setRemoving] = useState<PlanCourse | null>(null);

  const remove = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `${KEY}/${id}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [KEY] });
      setRemoving(null);
    },
  });

  const rows = useMemo<Row[] | undefined>(() => {
    // Unfinished courses first, so today's lessons are at the top
    const list = courses?.filter((c) => c.total > 0).sort((a, b) => Number(a.left.length === 0) - Number(b.left.length === 0));
    return list?.map((course, i) => {
      const doneToday = course.done.filter((l) => dayKey(new Date(l.at)) === today).length;
      const { plan, left } = course;
      return { course, color: COLORS[i % COLORS.length], doneToday, days: plan ? planDays(left, doneToday, today, plan.targetDate, plan.days) : [] };
    });
  }, [courses, today]);
  const locked = courses?.filter((c) => c.locked) ?? [];
  const planned = rows?.filter((r) => r.course.plan && r.course.left.length) ?? [];

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead crumb="Learning / Study plan" title="Study plan" />
        {isError && !courses ? (
          <LoadFailed what="your study plan" retry={() => refetch()} />
        ) : !rows ? (
          <DashSkeleton />
        ) : locked.length > 0 && locked.length === courses?.length ? (
          <PageNote
            title="Not in your plan yet"
            text={<>It spreads your lessons over the days you choose, up to your finish date. <UpgradeHint feature="studyplan" /></>}
          />
        ) : rows.length === 0 ? (
          <PageNote title="No lessons to plan" text="Once you have a course with lessons, you can pick a finish date here and see what to study each day." />
        ) : (
          <div className="cq">
            <div className="desk spl">
              <div className="spl-side">
                {planned.length ? <Today rows={planned} today={today} /> : null}
                <ul className="spl-courses" aria-label="Courses">
                  {rows.map((row, i) => (
                    <CourseLine key={row.course.id} row={row} index={i} onEdit={() => setEditing(row.course)} onRemove={() => setRemoving(row.course)} />
                  ))}
                </ul>
              </div>
              <Calendar rows={rows} today={today} />
            </div>
            {locked.length ? (
              <p className="prc-later">
                <span>Study plan isn't in your plan for {locked.map((c) => c.title).join(", ")}.</span>
              </p>
            ) : null}
          </div>
        )}
        {editing ? <PlanDialog course={editing} today={today} onClose={() => setEditing(null)} /> : null}
        <PanelDialog
          open={!!removing}
          onClose={() => {
            remove.reset();
            setRemoving(null);
          }}
          title="Remove plan?"
          description={`Your progress in ${removing?.title ?? "this course"} stays as it is.`}
          action="Remove"
          danger
          onAction={() => removing && remove.mutate(removing.id)}
          busy={remove.isPending}
          error={remove.error?.message}
        />
      </div>
    </DashboardLayout>
  );
}
