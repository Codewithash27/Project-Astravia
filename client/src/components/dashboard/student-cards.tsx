import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Bell, Check, Play } from "lucide-react";
import robot from "@/assets/copilot/robot.webp";
import fullStack from "@/assets/courses/full-stack.webp";
import dataAnalyst from "@/assets/courses/data-analyst.webp";
import genAi from "@/assets/courses/gen-ai.webp";
import systemDesign from "@/assets/courses/system-design.webp";
import { Person } from "@/components/dashboard/person";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCopilot } from "@/hooks/use-copilot";
import { UNREAD_KEY } from "@/hooks/use-unread";
import { getCourseThumbnailSrc } from "@/lib/course-thumbnail";
import { apiRequest } from "@/lib/queryClient";
import { addDays, weekStart, weekStreak, type Lesson } from "@/lib/study-progress";
import { cn } from "@/lib/utils";
import { ASSISTANT } from "@shared/brand";
import { dayKey } from "@shared/study-plan";

/** 3D pictures for the courses that have one, by the name of their cover. Any other course shows its own cover. */
const ART: Record<string, string> = { "full-stack": fullStack, python: dataAnalyst, "gen-ai": genAi, cloud: systemDesign };

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const minutes = (m: number | null) => (!m ? "" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);

export function Card({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <section className={cn("hm-card", className)} aria-label={label}>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- Announcement

type Note = { id: number; kind: string; title: string; body: string; readAt: string | null; from: { name: string; photo: string | null } | null };

/** The newest announcement the student has not read, behind a bell. Marked as read, it stays in Notifications. */
export function News() {
  const client = useQueryClient();
  const { data: notes } = useQuery<Note[]>({ queryKey: ["/api/notifications"] });
  const read = useMutation({
    mutationFn: (id: number) => apiRequest("POST", "/api/notifications/read", { id }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["/api/notifications"] });
      client.invalidateQueries({ queryKey: [UNREAD_KEY] });
    },
  });
  const note = notes?.find((n) => n.kind === "announcement" && !n.readAt);
  if (!note || (read.variables === note.id && !read.isError)) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="hm-bell" aria-label={`New announcement: ${note.title}`} title="New announcement"><Bell aria-hidden /></button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} collisionPadding={16} className="dsh-menu hm-news">
        <Person name={note.from?.name || "Announcement"} photo={note.from?.photo} teacher />
        <div>
          <b>{note.title}</b>
          <p>{note.body}</p>
          <button type="button" onClick={() => read.mutate(note.id)}>Mark as read</button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- Continue

/** The 3D picture of a course, else its own cover, else nothing. */
export function CourseArt({ cover }: { cover?: string | null }) {
  const art = ART[cover?.split("/").pop()?.replace(/\.\w+$/, "") ?? ""];
  const photo = art ? null : getCourseThumbnailSrc(cover);
  return art ? <img src={art} alt="" /> : photo ? <img className="photo" src={photo} alt="" onError={(e) => (e.currentTarget.hidden = true)} /> : null;
}

export function ContinueCard({ greeting, href, label, title, lines, cover }: { greeting: string; href: string; label: string; title: string; lines: string[]; cover?: string | null }) {
  return (
    <div className="hm-card hm-go">
      <header>
        <h1>{greeting}</h1>
        <News />
      </header>
      <Link href={href}>
        <small>{label}</small>
        <h2>{title}</h2>
        <span className="hm-art"><CourseArt cover={cover} /></span>
        <footer>
          <span>
            {lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </span>
          <span className="hm-round">
            <ArrowUpRight strokeWidth={2.2} aria-hidden />
          </span>
        </footer>
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------- Course progress

export function CourseStrip({ courses }: { courses: { id: number; title: string; progress: number }[] }) {
  const parts = courses.length < 2 ? 38 : 18;
  return (
    <Card className={cn("hm-strip", courses.length < 2 && "one")} label="Course progress">
      {courses.map((c, i) => (
        <Link key={c.id} href={`/student/my-courses/${c.id}`} aria-label={`${c.title}, ${c.progress}% done`}>
          <span>
            <span>{c.title}</span>
            <b>{c.progress}%</b>
          </span>
          <span className="hm-segs" style={{ gridTemplateColumns: `repeat(${parts}, 1fr)` }}>
            {Array.from({ length: parts }, (_, k) => (
              <i key={k} className={k < Math.round((c.progress / 100) * parts) ? (i ? "second" : "first") : undefined} />
            ))}
          </span>
        </Link>
      ))}
    </Card>
  );
}

// ---------------------------------------------------------------- Streak

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Flame({ lit }: { lit: boolean }) {
  return (
    <svg className={cn("hm-flame", !lit && "out")} width="74" height="88" viewBox="0 0 74 88" aria-hidden>
      <defs>
        <linearGradient id="hm-fo" x2=".3" y2="1"><stop stopColor="#ffd36b" /><stop offset=".55" stopColor="#ff8a3c" /><stop offset="1" stopColor="#f2542d" /></linearGradient>
        <linearGradient id="hm-fi" x2="0" y2="1"><stop stopColor="#fff6cf" /><stop offset="1" stopColor="#ffc24a" /></linearGradient>
      </defs>
      <path d="M40 2c4 14-7 20-13 29-2-4-3-7-3-11C12 29 4 41 4 54c0 18 14 32 33 32s33-14 33-32c0-13-7-22-13-30-1 6-3 10-7 12 2-13-2-26-10-34Z" fill="url(#hm-fo)"/><path d="M38 42c1 9-13 14-13 27 0 8 6 13 12.500 13S50 77 50 69c0-6-3-10-5-14-1 3-2 4-4 5 1-7 0-13-3-18Z" fill="url(#hm-fi)"/>
    </svg>
  );
}

export function StreakCard({ studied, examDays, now }: { studied: Set<string>; examDays: Set<string>; now: Date }) {
  const { weeks, safe } = weekStreak(studied, now);
  const monday = weekStart(now);
  const today = dayKey(now);
  const cells = Array.from({ length: 35 }, (_, i) => dayKey(addDays(monday, i - 28)));
  const state = (key: string) => (studied.has(key) ? "did" : examDays.has(key) ? "exam" : key > today ? "next" : key === today ? "today" : "miss");
  const spoken = { did: "studied", exam: "exam opens", next: "", today: "nothing yet", miss: "no study" };
  return (
    <Card className="hm-streak" label="Study streak">
      <div className="hm-run">
        <Flame lit={weeks > 0} />
        <div>
          <b>{weeks}</b>
          <h2>{weeks === 1 ? "week in a row" : "weeks in a row"}</h2>
          <small>
            {safe ? "This week is safe. Next one starts Monday." : weeks ? "Study once by Sunday to keep it going." : "Study once this week to start a streak."}
          </small>
        </div>
      </div>
      <div className="hm-month">
        <div aria-hidden>
          {cells.map((key) => (
            <i key={key} className={state(key)} />
          ))}
        </div>
        <small>
          <span><s className="did" />Studied</span>
          {examDays.size ? <span><s className="exam" />Exam opens</span> : null}
        </small>
      </div>
      <ol>
        {WEEK.map((name, i) => {
          const key = dayKey(addDays(monday, i));
          const is = state(key);
          return (
            <li key={name} className={cn(is, key === today && "now")}>
              <b>{is === "did" ? <Check strokeWidth={3} aria-hidden /> : <span aria-hidden>{addDays(monday, i).getDate()}</span>}</b>
              {key === today ? "Today" : name}
              {spoken[is] ? <span className="sr-only">, {spoken[is]}</span> : null}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// ---------------------------------------------------------------- Module path

const KIND: Record<string, string> = { video: "Video", quiz: "Quiz", pdf: "PDF", text: "Reading" };

export function PathCard({ number, count, title, lessons, currentId, finishedOn, lessonHref }: {
  number: number;
  count: number;
  title: string;
  lessons: Lesson[];
  currentId: number | null;
  finishedOn: (id: number) => string | null;
  lessonHref: (l: Lesson) => string;
}) {
  // At most five rows, with the current lesson second so the one before it stays in view
  const at = lessons.findIndex((l) => l.id === currentId);
  const start = Math.max(0, Math.min(at < 0 ? lessons.length : at - 1, lessons.length - 5));
  return (
    <Card className="hm-path" label="Current module">
      <header>
        <span className="hm-num">{number}</span>
        <div>
          <small>Module {number} of {count}</small>
          <h2>{title}</h2>
        </div>
      </header>
      <ol>
        {lessons.slice(start, start + 5).map((l) => {
          const here = l.id === currentId;
          return (
            <li key={l.id} className={here ? "here" : l.completed ? "done" : undefined}>
              <Link href={lessonHref(l)} aria-current={here ? "step" : undefined}>
                <b>{l.completed ? <Check strokeWidth={3} aria-hidden /> : here ? <Play fill="currentColor" strokeWidth={0} aria-hidden /> : null}</b>
                <span>
                  <span>{l.title}</span>
                  <small>{here ? "You are here" : l.completed ? finishedOn(l.id) ?? "Finished" : KIND[l.contentType] ?? "Lesson"}</small>
                </span>
                <time>{minutes(l.duration)}</time>
              </Link>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// ---------------------------------------------------------------- Quiz scores

export type QuizScore = { lessonId: number; title: string; percent: number };

export function QuizCard({ scores, mistakes }: { scores: QuizScore[]; mistakes: number | null }) {
  const best = Math.max(...scores.map((s) => s.percent));
  return (
    <Card className={cn("hm-quiz", !scores.length && "none")} label="Quiz scores">
      <div>
        <h2>Quiz scores</h2>
        <p>
          {!scores.length
            ? "Your score shows here after your first quiz."
            : mistakes === null
              ? scores.length === 1 ? "1 quiz so far" : `${scores.length} quizzes so far`
              : mistakes
                ? `${plural(mistakes, "mistake")} to go over`
                : "No mistakes left to go over"}
        </p>
        {mistakes ? <Link href="/student/practice" className="hm-btn soft">Practise</Link> : null}
      </div>
      {scores.length ? (
        <ul>
          {scores.slice(0, 3).map((s) => (
            <li key={s.lessonId} className={s.percent === best ? "best" : undefined} title={`${s.title}: ${s.percent}%`}>
              <span className="bar"><i style={{ height: `${Math.max(s.percent, 24)}%` }}>{s.percent}%</i></span>
              <span>{s.title.replace(/ quiz$/i, "")}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------- Astra

export function AstraCard({ tip }: { tip: { text: string; action: string; href: string } | null }) {
  const { ask, busy } = useCopilot(false);
  const [, go] = useLocation();
  const [text, setText] = useState("");
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && !busy) void ask(text);
    go("/student/ai-assistant");
  };
  return (
    <Card className="hm-astra" label={ASSISTANT}>
      <img src={robot} alt="" />
      <div>
        <small>{tip ? `${ASSISTANT}’s tip for today` : ASSISTANT}</small>
        <h2>{tip ? tip.text : "Stuck on something? Just ask."}</h2>
        {tip ? (
          <Link href={tip.href} className="hm-btn">
            <Play fill="currentColor" strokeWidth={0} aria-hidden />
            {tip.action}
          </Link>
        ) : null}
      </div>
      <form onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={`Ask ${ASSISTANT} anything`} aria-label={`Ask ${ASSISTANT}`} />
        <button type="submit" aria-label="Send">
          <ArrowUpRight strokeWidth={2.4} aria-hidden />
        </button>
      </form>
    </Card>
  );
}
