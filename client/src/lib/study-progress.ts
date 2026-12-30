import { dayKey, fromKey, planDays, type PlanLesson } from "@shared/study-plan";

/** Turns what a student did into the numbers on their dashboard. Dates are calendar days where the student is. */

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** The Monday of that week. */
export const weekStart = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
export const daysBetween = (from: Date, to: Date) => Math.round((addDays(to, 0).getTime() - addDays(from, 0).getTime()) / 86_400_000);

const endOf = (day: string) => fromKey(day).getTime() + 86_399_000;

export type Lesson = {
  id: number;
  moduleId: number;
  title: string;
  contentType: string;
  duration: number | null;
  isRequired: boolean | null;
  completed: boolean;
};
export type Module = { id: number; title: string; locked: boolean; lessons: Lesson[] };

/**
 * Weeks in a row with some study. This week only counts once it has a day in it, but an empty one does not
 * break the run until it is over.
 */
export function weekStreak(studied: Set<string>, now: Date) {
  const has = (monday: Date) => Array.from({ length: 7 }, (_, i) => dayKey(addDays(monday, i))).some((day) => studied.has(day));
  let monday = weekStart(now);
  const safe = has(monday);
  if (!safe) monday = addDays(monday, -7);
  let weeks = 0;
  while (has(monday)) {
    weeks += 1;
    monday = addDays(monday, -7);
  }
  return { weeks, safe };
}

/** The lessons that make up course progress: the required ones, or all of them when none is marked. */
export function countedLessons(modules: Module[]) {
  const all = modules.flatMap((m) => m.lessons);
  const required = all.filter((l) => l.isRequired);
  return required.length ? required : all;
}

export type RoadPoint = { at: number; count: number; title?: string };

/** Lessons finished over time, and the way to the finish date when the student has set one. */
export function road(counted: Lesson[], finishedAt: Map<number, number>, start: number, now: Date, plan: { targetDate: string; days: number[] } | null) {
  const done = counted
    .flatMap((l) => (finishedAt.has(l.id) ? [{ at: finishedAt.get(l.id)!, title: l.title }] : []))
    .sort((a, b) => a.at - b.at)
    .map((p, i) => ({ ...p, count: i + 1 }));
  const past: RoadPoint[] = [{ at: Math.min(start, done[0]?.at ?? start), count: 0 }, ...done];

  const today = dayKey(now);
  const ahead: RoadPoint[] = [];
  const left = counted.filter((l) => !l.completed) as PlanLesson[];
  if (plan && left.length && plan.targetDate >= today) {
    const doneToday = done.filter((p) => dayKey(new Date(p.at)) === today).length;
    let count = done.length;
    for (const day of planDays(left, doneToday, today, plan.targetDate, plan.days)) {
      count += day.lessons.length;
      ahead.push({ at: endOf(day.day), count });
    }
    if (ahead.length) ahead[ahead.length - 1].at = endOf(plan.targetDate); // the road ends on the date they picked
  }
  return { past, ahead };
}

const SKIP = new Set(["test", "exam", "quiz", "with", "from", "your", "this", "that", "basics", "short", "three", "answers", "written", "questions", "first", "build", "start"]);
const words = (text: string) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !SKIP.has(w));

/** A finished lesson the exam's own description mentions, so it is worth another look. */
export function lessonForExam(exam: { title: string; description?: string | null }, lessons: Lesson[]) {
  const asked = [...words(exam.description ?? ""), ...words(exam.title)];
  for (const word of asked) {
    const hit = lessons.find((l) => l.completed && l.contentType !== "quiz" && words(l.title).includes(word));
    if (hit) return hit;
  }
  return null;
}
