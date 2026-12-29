/**
 * Lesson quizzes: saves each submitted try and reports on them.
 * The browser sends only the picked options; the score is counted here.
 */
import type { Express } from "express";
import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { batchEnrollments, courses, enrollments, examAttempts, exams, lessons, modules, quizAttempts, users } from "@shared/schema";
import { parseLessonQuizData } from "@shared/course-quiz-data";
import { db } from "./db";
import { requireAdmin, requireUser } from "./guards";
import { moduleGate } from "./module-access";
import { storage } from "./storage";

const submitBody = z.object({
  lessonId: z.number().int().positive(),
  answers: z.array(z.number().int()).max(500),
  submitKey: z.string().min(8).max(64),
});

const percent = (score: number, total: number) => (total > 0 ? Math.round((score / total) * 100) : 0);
const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
const fullName = (u: { firstName: string; lastName: string; username: string }) =>
  `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.username;

/** Has this student submitted this quiz at least once? */
export async function hasQuizTry(userId: number, lessonId: number) {
  const [row] = await db
    .select({ id: quizAttempts.id })
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), eq(quizAttempts.lessonId, lessonId)))
    .limit(1);
  return !!row;
}

export function registerQuizAttemptRoutes(app: Express) {
  app.post("/api/quiz-attempts", requireUser, async (req, res) => {
    const parsed = submitBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "This quiz could not be read. Please try again." });
    const { lessonId, answers, submitKey } = parsed.data;
    const user = req.user!;
    try {
      const [row] = await db
        .select({ lesson: lessons, course: courses })
        .from(lessons)
        .innerJoin(modules, eq(modules.id, lessons.moduleId))
        .innerJoin(courses, eq(courses.id, modules.courseId))
        .where(eq(lessons.id, lessonId));
      if (!row || row.course.tenantId !== user.tenantId) return res.status(404).json({ message: "Quiz not found" });
      const quiz = parseLessonQuizData(row.lesson);
      if (!quiz?.questions.length) return res.status(400).json({ message: "This lesson has no quiz." });

      const active = await storage.getEnrollmentsByUser(user.id);
      if (!active.some((e) => e.courseId === row.course.id)) {
        return res.status(403).json({ message: "You must be enrolled in this course to take its quizzes." });
      }
      if (!(await moduleGate(user.id, row.course.id))(row.lesson.moduleId)) {
        return res.status(403).json({ message: "This module is locked for you. Ask your administrator to open it." });
      }

      const picked = quiz.questions.map((_, i) => answers[i] ?? -1);
      const mark = (chosen: number[]) => quiz.questions.map((q, i) => !!q.options?.find((o) => o.id === chosen[i])?.isCorrect);
      const score = mark(picked).filter(Boolean).length;
      await db
        .insert(quizAttempts)
        .values({ userId: user.id, lessonId, answers: picked, score, total: quiz.questions.length, submitKey })
        .onConflictDoNothing();
      const tries = await db
        .select({ id: quizAttempts.id, submitKey: quizAttempts.submitKey, answers: quizAttempts.answers, score: quizAttempts.score, total: quizAttempts.total })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.userId, user.id), eq(quizAttempts.lessonId, lessonId)))
        .orderBy(asc(quizAttempts.id));
      const at = tries.findIndex((t) => t.submitKey === submitKey);
      if (at < 0) return res.status(409).json({ message: "This submit was already used for another quiz." });
      const saved = tries[at];
      res.status(201).json({
        id: saved.id, score: saved.score, total: saved.total, percent: percent(saved.score, saved.total), attemptNumber: at + 1,
        right: mark(saved.answers), // per question: right or wrong, never which option was right
      });
    } catch (error) {
      console.error("[quiz-attempts] save", error);
      res.status(500).json({ message: "Your score could not be saved. Please try again." });
    }
  });

  /** The signed-in student's own tries, oldest first. */
  app.get("/api/quiz-attempts/user", requireUser, async (req, res) => {
    try {
      const rows = await db
        .select({
          id: quizAttempts.id,
          courseId: courses.id,
          moduleId: modules.id,
          lessonId: lessons.id,
          lessonTitle: lessons.title,
          courseTitle: courses.title,
          score: quizAttempts.score,
          total: quizAttempts.total,
          completedAt: quizAttempts.completedAt,
        })
        .from(quizAttempts)
        .innerJoin(lessons, eq(lessons.id, quizAttempts.lessonId))
        .innerJoin(modules, eq(modules.id, lessons.moduleId))
        .innerJoin(courses, eq(courses.id, modules.courseId))
        .where(eq(quizAttempts.userId, req.user!.id))
        .orderBy(asc(quizAttempts.id));
      const tries = new Map<number, number>();
      res.json(
        rows.map((r) => {
          const attemptNumber = (tries.get(r.lessonId) ?? 0) + 1;
          tries.set(r.lessonId, attemptNumber);
          return { ...r, attemptNumber, percent: percent(r.score, r.total) };
        }),
      );
    } catch (error) {
      console.error("[quiz-attempts] list", error);
      res.status(500).json({ message: "Could not load your quiz scores." });
    }
  });

  /** Reports page, MCQ tab: every quiz in the tenant with how students did. */
  app.get("/api/admin/quiz-report", requireAdmin, async (req, res) => {
    try {
      const tenantId = req.user!.tenantId;
      const quizzes = await db
        .select({ id: lessons.id, title: lessons.title, courseTitle: courses.title })
        .from(lessons)
        .innerJoin(modules, eq(modules.id, lessons.moduleId))
        .innerJoin(courses, eq(courses.id, modules.courseId))
        .where(and(eq(courses.tenantId, tenantId), sql`lower(${lessons.contentType}) = 'quiz'`))
        .orderBy(asc(lessons.id));
      const tries = quizzes.length
        ? await db
            .select({ userId: quizAttempts.userId, lessonId: quizAttempts.lessonId, score: quizAttempts.score, total: quizAttempts.total })
            .from(quizAttempts)
            .innerJoin(users, eq(users.id, quizAttempts.userId))
            .where(and(inArray(quizAttempts.lessonId, quizzes.map((q) => q.id)), eq(users.role, "student")))
            .orderBy(asc(quizAttempts.id))
        : [];

      const spread = [0, 0, 0, 0]; // 0-49, 50-69, 70-89, 90-100, as on the student's results page
      const byQuiz = new Map<number, Map<number, number[]>>();
      for (const t of tries) {
        const p = percent(t.score, t.total);
        spread[p < 50 ? 0 : p < 70 ? 1 : p < 90 ? 2 : 3] += 1;
        const people = byQuiz.get(t.lessonId) ?? new Map<number, number[]>();
        byQuiz.set(t.lessonId, people);
        people.set(t.userId, [...(people.get(t.userId) ?? []), p]);
      }
      res.json({
        attempts: tries.length,
        students: new Set(tries.map((t) => t.userId)).size,
        average: average(tries.map((t) => percent(t.score, t.total))),
        spread,
        quizzes: quizzes
          .map((q) => {
            const people = Array.from(byQuiz.get(q.id)?.values() ?? []);
            return {
              ...q,
              students: people.length,
              attempts: people.reduce((n, list) => n + list.length, 0),
              average: average(people.flat()),
              firstTry: average(people.map((list) => list[0])),
              bestTry: average(people.map((list) => Math.max(...list))),
            };
          })
          .sort((a, b) => b.attempts - a.attempts),
      });
    } catch (error) {
      console.error("[quiz-attempts] report", error);
      res.status(500).json({ message: "Could not load the quiz report." });
    }
  });

  /** Batch page, Performance tab: progress, quiz and exam marks of each member over the batch's courses. */
  app.get("/api/admin/batches/:id/performance", requireAdmin, async (req, res) => {
    try {
      const batch = await storage.getBatch(Number(req.params.id) || 0);
      if (!batch || batch.tenantId !== req.user!.tenantId) return res.status(404).json({ message: "Batch not found" });
      const courseIds = await storage.getBatchCourseIds(batch.id);
      const members = await db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, username: users.username })
        .from(batchEnrollments)
        .innerJoin(users, eq(users.id, batchEnrollments.userId))
        .where(and(eq(batchEnrollments.batchId, batch.id), eq(users.role, "student")));
      if (members.length === 0 || courseIds.length === 0) return res.json([]);
      const ids = members.map((m) => m.id);

      const [progress, quizRows, examRows] = await Promise.all([
        db
          .select({ userId: enrollments.userId, value: enrollments.progress })
          .from(enrollments)
          .where(and(inArray(enrollments.userId, ids), inArray(enrollments.courseId, courseIds))),
        db
          .select({ userId: quizAttempts.userId, lessonId: quizAttempts.lessonId, score: quizAttempts.score, total: quizAttempts.total })
          .from(quizAttempts)
          .innerJoin(lessons, eq(lessons.id, quizAttempts.lessonId))
          .innerJoin(modules, eq(modules.id, lessons.moduleId))
          .where(and(inArray(quizAttempts.userId, ids), inArray(modules.courseId, courseIds))),
        db
          .select({ userId: examAttempts.userId, score: examAttempts.score, total: examAttempts.maxScore })
          .from(examAttempts)
          .innerJoin(exams, eq(exams.id, examAttempts.examId))
          .where(
            and(
              inArray(examAttempts.userId, ids),
              inArray(exams.courseId, courseIds),
              or(isNull(exams.batchId), eq(exams.batchId, batch.id)),
              isNotNull(examAttempts.score),
              sql`${examAttempts.maxScore} > 0`,
            ),
          ),
      ]);

      res.json(
        members
          .map((m) => {
            const best = new Map<number, number>(); // best try per quiz
            for (const q of quizRows) {
              if (q.userId === m.id) best.set(q.lessonId, Math.max(best.get(q.lessonId) ?? 0, percent(q.score, q.total)));
            }
            return {
              id: m.id,
              name: fullName(m),
              username: m.username,
              progress: average(progress.filter((p) => p.userId === m.id).map((p) => p.value)) ?? 0,
              quizzes: best.size,
              quizAverage: average(Array.from(best.values())),
              examAverage: average(examRows.filter((e) => e.userId === m.id).map((e) => percent(e.score!, e.total!))),
            };
          })
          .sort((a, b) => a.progress - b.progress || a.name.localeCompare(b.name)),
      );
    } catch (error) {
      console.error("[quiz-attempts] batch performance", error);
      res.status(500).json({ message: "Could not load this batch's performance." });
    }
  });
}
