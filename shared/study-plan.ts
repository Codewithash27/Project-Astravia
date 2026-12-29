/** Spreads the lessons of a course over the days a student picked, up to their target date. */
export type PlanLesson = { id: number; moduleId: number; title: string; contentType: string; duration: number | null };

/** "2027-01-05" for a local date. Study days are calendar days where the student is, so no time zones here. */
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Every study day from `today` to `target`, both included. */
export function studyDays(today: string, target: string, weekdays: number[]): string[] {
  const out: string[] = [];
  const end = fromKey(target);
  for (const d = fromKey(today); d <= end && out.length < 800; d.setDate(d.getDate() + 1)) {
    if (weekdays.includes(d.getDay())) out.push(dayKey(d));
  }
  return out;
}

export type PlanDay = { day: string; lessons: PlanLesson[] };

/**
 * Worked out fresh each time, so a missed day simply moves its lessons on. Lessons done today are counted in
 * (`doneToday`), otherwise finishing today's lesson would pull tomorrow's into today.
 */
export function planDays(left: PlanLesson[], doneToday: number, today: string, target: string, weekdays: number[]): PlanDay[] {
  const days = studyDays(today, target, weekdays);
  if (days.length === 0) return [];
  const done = days[0] === today ? doneToday : 0;
  const total = left.length + done;
  const byDay = new Map<string, PlanLesson[]>();
  left.forEach((lesson, i) => {
    const day = days[Math.floor(((i + done) * days.length) / total)];
    byDay.set(day, [...(byDay.get(day) ?? []), lesson]);
  });
  return days.filter((d) => byDay.has(d)).map((day) => ({ day, lessons: byDay.get(day)! }));
}
