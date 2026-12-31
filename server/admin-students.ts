/** The admin's list of students, with what the page shows about each: courses, plan, payments, last exam. */
import type { Express } from "express";
import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import { batchEnrollments, batches, courses, enrollments, examAttempts, exams, lessonProgress, orders, users } from "@shared/schema";
import { db } from "./db";
import { studentPlans } from "./feature-access";
import { requireAdmin } from "./guards";

async function adminStudents(tenantId: number) {
  const mine = and(eq(users.tenantId, tenantId), eq(users.role, "student"));
  const [people, enrolled, paid, inBatch, attempts, plans] = await Promise.all([
    db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username, email: users.email, mobile: users.mobileNumber, photo: users.profilePhoto })
      .from(users)
      .where(mine)
      .orderBy(desc(users.id)),
    db
      .select({ userId: enrollments.userId, id: courses.id, title: courses.title, cover: courses.thumbnail, progress: enrollments.progress, start: enrollments.enrolledAt })
      .from(enrollments)
      .innerJoin(courses, eq(courses.id, enrollments.courseId))
      .innerJoin(users, eq(users.id, enrollments.userId))
      .where(and(mine, eq(courses.tenantId, tenantId)))
      .orderBy(desc(enrollments.enrolledAt)),
    db.select({ userId: orders.userId, paise: orders.amountPaise }).from(orders).where(and(eq(orders.tenantId, tenantId), eq(orders.status, "paid"))),
    db
      .select({ userId: batchEnrollments.userId, name: batches.name })
      .from(batchEnrollments)
      .innerJoin(batches, eq(batches.id, batchEnrollments.batchId))
      .where(and(eq(batches.tenantId, tenantId), eq(batches.isActive, true), ne(batchEnrollments.status, "dropped")))
      .orderBy(asc(batches.id)),
    db
      .selectDistinctOn([examAttempts.userId], { userId: examAttempts.userId, title: exams.title, type: exams.examType, reviewedAt: examAttempts.reviewedAt, score: examAttempts.score, of: examAttempts.maxScore })
      .from(examAttempts)
      .innerJoin(exams, eq(exams.id, examAttempts.examId))
      .where(and(eq(exams.tenantId, tenantId), isNotNull(examAttempts.completedAt)))
      .orderBy(examAttempts.userId, desc(examAttempts.completedAt)),
    studentPlans(tenantId),
  ]);

  const group = <T extends { userId: number }>(rows: T[]) => {
    const out = new Map<number, T[]>();
    for (const r of rows) out.set(r.userId, [...(out.get(r.userId) ?? []), r]);
    return out;
  };
  const [courseBy, paidBy, batchBy] = [group(enrolled), group(paid), group(inBatch)];
  const examBy = new Map(attempts.map((a) => [a.userId, a]));

  return people.map((p) => {
    const exam = examBy.get(p.id);
    const marked = exam && exam.score !== null && !!exam.of && (exam.type === "mcq" || !!exam.reviewedAt);
    return {
      ...p,
      // The one they are still busy with comes first.
      courses: (courseBy.get(p.id) ?? [])
        .map(({ userId, ...c }) => ({ ...c, progress: Math.max(0, Math.min(100, c.progress)) }))
        .sort((a, b) => Number(a.progress >= 100) - Number(b.progress >= 100)),
      plan: plans.get(p.id) ?? null,
      batches: (batchBy.get(p.id) ?? []).map((b) => b.name),
      paid: (paidBy.get(p.id) ?? []).reduce((n, o) => n + o.paise, 0) / 100,
      lastExam: exam ? { title: exam.title, result: marked ? `${exam.score} of ${exam.of}` : "Being checked" } : null,
    };
  });
}

export function registerAdminStudentRoutes(app: Express) {
  app.get("/api/admin/students", requireAdmin, async (req, res) => {
    try {
      res.json(await adminStudents(req.user!.tenantId));
    } catch (error) {
      console.error("[admin-students]", error);
      res.status(500).json({ message: "The students did not load. Please try again." });
    }
  });

  // When each lesson was finished, for the calendar on the student's page.
  app.get("/api/admin/students/:id/lessons", requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) return res.status(400).json({ message: "Wrong student" });
      const rows = await db
        .select({ at: lessonProgress.completedAt })
        .from(lessonProgress)
        .innerJoin(users, eq(users.id, lessonProgress.userId))
        .where(and(eq(users.id, id), eq(users.tenantId, req.user!.tenantId), eq(users.role, "student"), eq(lessonProgress.completed, true)));
      res.json(rows.map((r) => r.at));
    } catch (error) {
      console.error("[admin-students]", error);
      res.status(500).json({ message: "The lessons did not load. Please try again." });
    }
  });
}
