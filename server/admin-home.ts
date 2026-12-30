/** Everything the admin dashboard shows, in one request. All of it is limited to the admin's own institute. */
import type { Express } from "express";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { batchCourses, batchEnrollments, batches, courses, enrollments, examAttempts, exams, lessonProgress, orders, users } from "@shared/schema";
import { examPhase } from "@shared/exam-window";
import { dayKey, fromKey } from "@shared/study-plan";
import { db } from "./db";
import { planCounts } from "./feature-access";
import { questionsWaiting } from "./forum";
import { requireAdmin } from "./guards";
import { knownZone } from "./student-answers";
import { storage } from "./storage";

const DAY = 86_400_000;
const NEW_STUDENTS = 30;

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim() || "Student";
const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0);
const plus = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** The calendar day of a moment where the admin is, as "2027-01-05". */
const dayIn = (zone: string) => {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (d: Date) => format.format(d);
};

/** How many different students finished a lesson in each day, week (from Monday) and month, oldest first. */
function studying(rows: { userId: number; day: string }[], today: string) {
  // The database clock can run a little ahead of this one; nothing is studied tomorrow.
  const list = rows.map((r) => ({ userId: r.userId, day: r.day > today ? today : r.day }));
  const now = fromKey(today);
  const first = list.reduce((a, r) => (r.day < a ? r.day : a), today);
  const between = (from: string, before: string) => new Set(list.filter((r) => r.day >= from && r.day < before).map((r) => r.userId)).size;
  const monday = plus(now, -((now.getDay() + 6) % 7));

  /** At least `min` steps, more when there is older study to show, never over `max`. */
  const steps = (min: number, max: number, start: (back: number) => Date) => {
    const out: { start: string; students: number }[] = [];
    for (let back = 0; back < max && (back < min || dayKey(start(back - 1)) > first); back++) {
      const from = dayKey(start(back));
      out.unshift({ start: from, students: between(from, dayKey(start(back - 1))) });
    }
    return out;
  };
  return {
    days: steps(7, 30, (back) => plus(now, -back)),
    weeks: steps(6, 26, (back) => plus(monday, -7 * back)),
    months: steps(3, 12, (back) => new Date(now.getFullYear(), now.getMonth() - back, 1)),
    lastSevenDays: between(dayKey(plus(now, -6)), dayKey(plus(now, 1))),
  };
}

async function adminHome(tenantId: number, zone: string) {
  const dayOf = dayIn(zone);
  const now = new Date();
  const today = dayOf(now);
  const thisMonth = today.slice(0, 7);
  const lastMonth = dayKey(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).slice(0, 7);

  const [students, courseRows, enrolled, studied, orderRows, batchRows, members, batchLinks, examRows, taken, questions, papers, plans] = await Promise.all([
    db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, photo: users.profilePhoto })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(users.role, "student")))
      .orderBy(asc(users.id)),
    db.select({ id: courses.id, title: courses.title }).from(courses).where(eq(courses.tenantId, tenantId)).orderBy(asc(courses.id)),
    db
      .select({ userId: enrollments.userId, courseId: enrollments.courseId, at: enrollments.enrolledAt, progress: enrollments.progress })
      .from(enrollments)
      .innerJoin(courses, eq(courses.id, enrollments.courseId))
      .innerJoin(users, eq(users.id, enrollments.userId))
      .where(and(eq(courses.tenantId, tenantId), eq(users.role, "student")))
      .orderBy(asc(enrollments.enrolledAt), asc(enrollments.id)),
    db
      .selectDistinct({
        userId: lessonProgress.userId,
        day: sql<string>`to_char(${lessonProgress.completedAt} at time zone 'UTC' at time zone ${zone}, 'YYYY-MM-DD')`,
      })
      .from(lessonProgress)
      .innerJoin(users, eq(users.id, lessonProgress.userId))
      .where(and(eq(users.tenantId, tenantId), eq(users.role, "student"), gte(lessonProgress.completedAt, new Date(+now - 366 * DAY)))),
    db
      .select({ userId: orders.userId, packageId: orders.packageId, name: orders.packageName, status: orders.status, paise: orders.amountPaise, paidAt: orders.paidAt, createdAt: orders.createdAt })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), inArray(orders.status, ["paid", "failed"])))
      .orderBy(desc(orders.createdAt)),
    db
      .select({ id: batches.id, name: batches.name, time: batches.batchTime, firstName: users.firstName, lastName: users.lastName })
      .from(batches)
      .leftJoin(users, eq(users.id, batches.trainerId))
      .where(and(eq(batches.tenantId, tenantId), eq(batches.isActive, true), or(isNull(batches.endDate), gte(batches.endDate, today))))
      .orderBy(asc(batches.id)),
    db
      .select({ batchId: batchEnrollments.batchId, userId: batchEnrollments.userId })
      .from(batchEnrollments)
      .innerJoin(batches, eq(batches.id, batchEnrollments.batchId))
      .where(and(eq(batches.tenantId, tenantId), ne(batchEnrollments.status, "dropped"))),
    db
      .select({ batchId: batchCourses.batchId, courseId: batchCourses.courseId })
      .from(batchCourses)
      .innerJoin(batches, eq(batches.id, batchCourses.batchId))
      .where(eq(batches.tenantId, tenantId)),
    db
      .select({ id: exams.id, title: exams.title, courseId: exams.courseId, opensAt: exams.opensAt, closesAt: exams.closesAt, accepting: exams.acceptingResponses })
      .from(exams)
      .where(eq(exams.tenantId, tenantId))
      .orderBy(asc(exams.id)),
    db
      .selectDistinct({ examId: examAttempts.examId, userId: examAttempts.userId })
      .from(examAttempts)
      .innerJoin(exams, eq(exams.id, examAttempts.examId))
      .where(and(eq(exams.tenantId, tenantId), isNotNull(examAttempts.completedAt))),
    questionsWaiting(tenantId),
    storage.attemptsToGrade(tenantId),
    planCounts(tenantId),
  ]);

  const person = new Map(students.map((s) => [s.id, s]));
  const courseTitle = new Map(courseRows.map((c) => [c.id, c.title]));
  const inCourse = new Map<number, typeof enrolled>();
  const progress = new Map<string, number>();
  const firstCourse = new Map<number, (typeof enrolled)[number]>();
  for (const e of enrolled) {
    inCourse.set(e.courseId, [...(inCourse.get(e.courseId) ?? []), e]);
    progress.set(`${e.userId}:${e.courseId}`, e.progress);
    if (!firstCourse.has(e.userId)) firstCourse.set(e.userId, e);
  }

  // ---- Money
  const paid = orderRows.filter((o) => o.status === "paid").map((o) => ({ ...o, at: o.paidAt ?? o.createdAt }));
  const month = (key: string) => {
    const list = paid.filter((o) => dayOf(o.at).startsWith(key));
    return { amount: list.reduce((n, o) => n + o.paise, 0) / 100, orders: list.length };
  };
  const paidBy = new Map<number, number>();
  for (const o of paid) paidBy.set(o.userId, (paidBy.get(o.userId) ?? 0) + o.paise);

  // A failed payment needs a look for a month, unless the student then paid for the same thing. One row each.
  const tried = new Set<string>();
  const failed = orderRows.filter((o) => {
    const key = `${o.userId}:${o.packageId}`;
    if (o.status !== "failed" || +now - +o.createdAt > 30 * DAY || tried.has(key)) return false;
    tried.add(key);
    return !paid.some((p) => p.userId === o.userId && p.packageId === o.packageId && p.at >= o.createdAt);
  });

  // ---- Newest students. Accounts have no date of their own, so someone without a course takes the one of the account before.
  let joined = 0;
  const newest = students
    .map((s) => {
      const first = firstCourse.get(s.id);
      if (first) joined = Math.max(joined, +first.at);
      return { s, first, order: first ? +first.at : joined };
    })
    .sort((a, b) => b.order - a.order || b.s.id - a.s.id)
    .slice(0, NEW_STUDENTS);

  return {
    sales: { thisMonth: month(thisMonth), lastMonth: month(lastMonth) },
    waiting: {
      questions,
      papers: papers.count,
      oldestPaper: papers.oldest,
      failed: failed.map((o) => ({
        student: person.has(o.userId) ? fullName(person.get(o.userId)!) : "Deleted user",
        name: o.name,
        amount: o.paise / 100,
        at: o.createdAt,
      })),
    },
    courses: courseRows.map((c) => {
      const list = inCourse.get(c.id) ?? [];
      return { id: c.id, title: c.title, students: list.length, average: average(list.map((e) => e.progress)) };
    }),
    studying: { students: students.length, ...studying(studied, today) },
    batches: batchRows.map((b) => {
      const ids = members.filter((m) => m.batchId === b.id && person.has(m.userId)).map((m) => m.userId);
      const its = batchLinks.filter((l) => l.batchId === b.id).map((l) => l.courseId);
      return {
        id: b.id,
        name: b.name,
        time: b.time,
        trainer: b.firstName === null ? null : fullName({ firstName: b.firstName, lastName: b.lastName ?? "" }),
        students: ids.length,
        average: average(ids.map((u) => average(its.map((c) => progress.get(`${u}:${c}`) ?? 0)))),
      };
    }),
    exams: examRows
      .filter((e) => e.accepting !== false && examPhase(e) !== "over")
      .map(({ accepting, courseId, ...e }) => {
        const list = new Set((inCourse.get(courseId) ?? []).map((x) => x.userId));
        return { ...e, course: courseTitle.get(courseId) ?? "", of: list.size, took: taken.filter((t) => t.examId === e.id && list.has(t.userId)).length };
      }),
    plans,
    newest: newest.map(({ s, first }) => ({
      id: s.id,
      name: fullName(s),
      photo: s.photo,
      course: first ? (courseTitle.get(first.courseId) ?? null) : null,
      joined: first?.at ?? null,
      paid: (paidBy.get(s.id) ?? 0) / 100,
    })),
  };
}

export function registerAdminHomeRoutes(app: Express) {
  app.get("/api/admin/home", requireAdmin, async (req, res) => {
    try {
      res.json(await adminHome(req.user!.tenantId, knownZone(req.query.zone)));
    } catch (error) {
      console.error("[admin-home]", error);
      res.status(500).json({ message: "The dashboard did not load. Please try again." });
    }
  });
}
