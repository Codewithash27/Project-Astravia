import { useRef, useState } from "react";
import { BookOpen, ClipboardList, Lock, Play, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { CourseCover, courseTone } from "@/components/courses/course-cover";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Card } from "@/components/dashboard/student-cards";
import { Segments } from "@/components/students/student-table";
import { useShop } from "@/hooks/use-shop";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { cn } from "@/lib/utils";

type Course = { id: number; title: string; thumbnail: string | null; description?: string | null; difficulty?: string | null };
type Enrollment = { courseId: number; progress: number | null; completedAt: string | null };
type Lesson = { id: number; title: string; contentType: string; duration: number | null; completed: boolean };
type Module = { id: number; title: string; locked: boolean; lessons: Lesson[] };
/** GET /api/course-progress/:id */
type Progress = { modules: Module[] };
/** Time-limited access from a paid package (GET /api/checkout/my-access). */
type Access = { courseId: number; courseTitle: string; accessExpiresAt: string; expired: boolean; renewSlug: string | null };

const DAY = 86_400_000;
const day = (d: string) => {
  const date = new Date(d);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
};
const isQuiz = (l: Lesson) => l.contentType?.toLowerCase() === "quiz";

function openText(a?: Access) {
  if (!a || a.expired) return null;
  const left = Math.floor((new Date(a.accessExpiresAt).getTime() - Date.now()) / DAY);
  if (left < 1) return "Access ends today";
  if (left <= 7) return left === 1 ? "Access ends tomorrow" : `Access ends in ${left} days`;
  return `Open until ${day(a.accessExpiresAt)}`;
}

type Row = { course: Course; pct: number; finishedOn: string | null; until: string | null };

/** What is left in the open modules, in the order to do it: lessons first, quizzes last. */
const leftIn = (modules: Module[]) => {
  const left = modules.filter((m) => !m.locked).flatMap((module) => module.lessons.filter((l) => !l.completed).map((lesson) => ({ module, lesson })));
  return [...left.filter((x) => !isQuiz(x.lesson)), ...left.filter((x) => isQuiz(x.lesson))];
};

const plain = (html: string) => new DOMParser().parseFromString(html.replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, " $&"), "text/html").body.textContent!.replace(/\s+/g, " ").trim();

const LessonIcon = ({ lesson }: { lesson: Lesson }) => {
  const kind = lesson.contentType?.toLowerCase();
  return kind === "video" ? <Play /> : kind === "quiz" ? <ClipboardList /> : <BookOpen />;
};

type Left = ReturnType<typeof leftIn>;
const lessonPath = (courseId: number, x: Left[number]) => `/student/my-courses/${courseId}?module=${x.module.id}&lesson=${x.lesson.id}`;

/** The next lessons of the chosen course. With room to spare each one also says which module it is in. */
function UpNext({ courseId, left, count, wide }: { courseId: number; left: Left; count: number; wide?: boolean }) {
  return (
    <ul className={cn("mc-next", wide && "wide")}>
      {left.slice(0, count).map((x) => (
        <li key={x.lesson.id}>
          <Link href={lessonPath(courseId, x)} title={x.lesson.title}>
            <i aria-hidden><LessonIcon lesson={x.lesson} /></i>
            <span>{x.lesson.title}</span>
            {wide ? <small className="in">{x.module.title}</small> : null}
            {x.lesson.duration ? <small>{x.lesson.duration} min</small> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Everything about the chosen course, the way the admin sees it, with what to do next in place of the students. */
function Side({ row, modules, left, failed, certificate, next }: { row: Row; modules?: Module[]; left: Left; failed: boolean; certificate: boolean; next: boolean }) {
  const { course, pct } = row;
  const home = `/student/my-courses/${course.id}`;
  const finished = pct >= 100;
  const about = plain(course.description ?? "");
  return (
    <>
      <div className={cn("hm-card co-id", `k${courseTone(course)}`)}>
        <h2>{course.title}</h2>
        {about ? <p className="co-about">{about}</p> : null}
        <div className="co-act">
          <Link href={left[0] ? lessonPath(course.id, left[0]) : home} className="tp-open">{left[0] ? (pct > 0 ? "Continue" : "Start") : "Open course"}</Link>
          {finished && certificate ? <Link href="/student/certificates" className="tp-open">Certificate</Link> : null}
        </div>
      </div>
      <Card className="co-b" label="Modules and lessons">
        <header><h2>Modules</h2></header>
        {modules?.length ? (
          <ul>
            {modules.map((m) => {
              const done = m.lessons.length ? Math.round((m.lessons.filter((l) => l.completed).length / m.lessons.length) * 100) : 0;
              return (
                <li key={m.id}>
                  <p><span>{m.title}</span>{m.locked ? <span className="mc-lock" title="Ask your teacher to open it"><Lock aria-hidden /> Locked</span> : <span>{done}%</span>}</p>
                  <Segments percent={done} parts={20} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p role={failed ? "alert" : undefined}>{modules ? "No modules yet" : failed ? "The modules did not load. You can still open the course." : "Loading"}</p>
        )}
        {next && left.length ? (
          <>
            <header><h2>Up next</h2></header>
            <UpNext courseId={course.id} left={left} count={3} />
          </>
        ) : null}
      </Card>
    </>
  );
}

/** Under the cover, the same on every tile. */
const Words = ({ title, small, end }: { title: string; small: string; end: string }) => (
  <span className="co-t">
    <b title={title}>{title}</b>
    <span className="co-f"><span>{small}</span><span>{end}</span></span>
  </span>
);

const TABS = [["all", "All"], ["now", "In progress"], ["done", "Finished"]] as const;

export default function StudentMyCourses() {
  const all = useQuery<Course[]>({ queryKey: ["/api/courses"] });
  const mine = useQuery<Enrollment[]>({ queryKey: ["/api/enrollments/user"] });
  const { data: access = [] } = useQuery<Access[]>({ queryKey: ["/api/checkout/my-access"] });
  const { data: shop } = useShop();
  const { lacks } = useStudentFeatures();

  const percent = (e: Enrollment) => Math.min(100, Math.max(0, Math.round(Number(e.progress) || 0)));
  // What is under way comes first, finished courses last.
  const rows: Row[] = (mine.data ?? [])
    .flatMap((e) => {
      const course = all.data?.find((c) => c.id === e.courseId);
      return course ? [{ course, pct: percent(e), finishedOn: e.completedAt, until: openText(access.find((a) => a.courseId === course.id)) }] : [];
    })
    .sort((a, b) => Number(a.pct === 100) - Number(b.pct === 100) || b.pct - a.pct);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("all");
  const [find, setFind] = useState("");
  const side = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const row = rows.find((r) => r.course.id === picked) ?? rows[0];
  const progress = useQuery<Progress>({ queryKey: [`/api/course-progress/${row?.course.id}`], enabled: !!row });
  const modules = progress.data?.modules;
  const left = row && row.pct < 100 && modules ? leftIn(modules) : [];

  const ended = access.filter((a) => a.expired);
  const total = rows.length + ended.length;
  const canBuy = !!shop?.courses.length || !!shop?.plans.length;

  // Tabs and search only help once there are many.
  const many = rows.length > 4;
  const inTab = (r: Row, t: typeof tab) => t === "all" || (t === "done") === (r.pct === 100);
  const q = many ? find.trim().toLowerCase() : "";
  const shown = many ? rows.filter((r) => inTab(r, tab) && r.course.title.toLowerCase().includes(q)) : rows;
  // One or two courses leave room for large covers, and for the next lessons under them.
  const few = total > 0 && total <= 2;
  const others = !q && (!many || tab === "all");

  const pick = (id: number) => {
    setPicked(id);
    // On a phone the details stand under the courses.
    requestAnimationFrame(() => {
      const el = side.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };

  let body;
  if (all.isLoading || mine.isLoading) {
    body = <div className="co-grid" aria-busy="true">{Array.from({ length: 3 }, (_, i) => <div key={i} className="hm-card hm-wait" />)}</div>;
  } else if (all.isError || mine.isError) {
    body = (
      <div className="hm-card co-none" role="alert">
        <p>Your courses did not load.</p>
        <button type="button" className="hm-btn" onClick={() => { all.refetch(); mine.refetch(); }}>Try again</button>
      </div>
    );
  } else if (!total) {
    body = <div className="hm-card co-none"><p>You have no course yet. Your teacher can add you to one.</p>{canBuy ? <Link href="/student/shop" className="hm-btn">Open the shop</Link> : null}</div>;
  } else if (!shown.length && !others) {
    body = <div className="hm-card co-none"><p>{q ? "No course matches this search." : "No courses here."}</p></div>;
  } else {
    body = (
      <div className="co-grid">
        {shown.map((r) => (
          <button key={r.course.id} type="button" className="hm-card co-c" aria-pressed={r === row} onClick={() => pick(r.course.id)}>
            <CourseCover course={r.course} />
            <Words title={r.course.title} small={r.pct === 100 && r.finishedOn ? `Finished on ${day(r.finishedOn)}` : r.until ?? r.course.difficulty ?? ""} end={`${r.pct}%`} />
          </button>
        ))}
        {others ? ended.map((a) => {
          const inside = (
            <>
              <CourseCover course={all.data?.find((c) => c.id === a.courseId) ?? shop?.courses.flatMap((o) => o.courses).find((c) => c.id === a.courseId) ?? { id: a.courseId, thumbnail: null }} />
              <Words title={a.courseTitle} small={`Ended on ${day(a.accessExpiresAt)}`} end={a.renewSlug ? "Renew" : "Contact us"} />
            </>
          );
          return a.renewSlug
            ? <Link key={`e${a.courseId}`} href={`/checkout/${a.renewSlug}`} className="hm-card co-c off" title="Your progress is saved.">{inside}</Link>
            : <div key={`e${a.courseId}`} className="hm-card co-c off">{inside}</div>;
        }) : null}
      </div>
    );
  }

  return (
    <DashboardLayout>
      <div className="hm barred mc-page">
        <div className={cn("co", row && "open")}>
          <Card className="tp-card co-panel">
            <header className="hm-top co-top tp-bar">
              <MobileMenuButton />
              <h1>My courses</h1>
              {many ? (
                <>
                  <div className="tp-tabs" role="group" aria-label="Show">
                    {TABS.map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}<span>{rows.filter((r) => inTab(r, id)).length}</span></button>
                    ))}
                  </div>
                  <label className="tp-find"><Search aria-hidden /><input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" aria-label="Search your courses" /></label>
                </>
              ) : null}
            </header>
            <div className={cn("co-list", few && "few")}>
              {body}
              {few && row && left.length ? (
                <section className="mc-up" aria-label={`Up next in ${row.course.title}`}>
                  <h2>Up next in {row.course.title}</h2>
                  <UpNext courseId={row.course.id} left={left} count={4} wide />
                </section>
              ) : null}
            </div>
          </Card>
          {row ? (
            <aside ref={side} className="co-side" key={row.course.id} aria-label={row.course.title}>
              <Side row={row} modules={modules} left={left} next={!few} failed={progress.isError} certificate={!lacks(row.course.id, "certificate")} />
            </aside>
          ) : null}
        </div>
      </div>
    </DashboardLayout>
  );
}
