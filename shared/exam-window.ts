/**
 * When students can start an exam. Both dates are optional: no `opensAt` means it is open as soon as it is
 * published, no `closesAt` means it stays open. `closesAt` is the last moment to START; someone already
 * writing gets their full time. The "accepting responses" switch is separate and always wins.
 */
type Dates = { opensAt?: Date | string | null; closesAt?: Date | string | null };

export type ExamPhase = "soon" | "open" | "over";

export function examPhase(exam: Dates, now = Date.now()): ExamPhase {
  if (exam.opensAt && now < +new Date(exam.opensAt)) return "soon";
  if (exam.closesAt && now >= +new Date(exam.closesAt)) return "over";
  return "open";
}

/** "5 Jan 2027, 10:00 am", in the reader's time zone (the browser's unless one is given). */
export const examDate = (date: Date | string, timeZone?: string) =>
  new Date(date).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });

/** The one date that matters now, or null for an exam without dates. */
export function examWhen(exam: Dates, now = Date.now()): string | null {
  const phase = examPhase(exam, now);
  if (phase === "soon") return `Opens ${examDate(exam.opensAt!)}`;
  if (!exam.closesAt) return null;
  return `${phase === "over" ? "Closed" : "Start by"} ${examDate(exam.closesAt)}`;
}
