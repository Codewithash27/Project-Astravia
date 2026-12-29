/** Practice questions and study plans: both are only the student's own help and never count as results. */
import type { Express } from "express";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { courses, lessonProgress, lessons, modules, quizAttempts, studyPlans } from "@shared/schema";
import { parseLessonQuizData } from "@shared/course-quiz-data";
import { dayKey, fromKey } from "@shared/study-plan";
import { db } from "./db";
import { featureGate, notInPlan } from "./feature-access";
import { requireUser } from "./guards";
import { moduleGate } from "./module-access";
import { storage } from "./storage";

/** The student's courses with every lesson they can open, in course order. */
async function openCourses(userId: number) {
  const ids = (await storage.getEnrollmentsByUser(userId)).map((e) => e.courseId);
  if (ids.length === 0) return [];
  const [own, rows] = await Promise.all([
    db.select({ id: courses.id, title: courses.title, cover: courses.thumbnail }).from(courses).where(inArray(courses.id, ids)).orderBy(asc(courses.title)),
    db
      .select({ courseId: modules.courseId, lesson: lessons })
      .from(lessons)
      .innerJoin(modules, eq(modules.id, lessons.moduleId))
      .where(inArray(modules.courseId, ids))
      .orderBy(asc(modules.order), asc(modules.id), asc(lessons.order), asc(lessons.id)),
  ]);
  return Promise.all(
    own.map(async (c) => {
      const canOpen = await moduleGate(userId, c.id);
      return { ...c, lessons: rows.filter((r) => r.courseId === c.id && canOpen(r.lesson.moduleId)).map((r) => r.lesson) };
    }),
  );
}

const planBody = z.object({
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => dayKey(fromKey(d)) === d, "Pick a date"),
  days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day").max(7),
});

export function registerStudyRoutes(app: Express) {
  /**
   * Questions from quizzes the student has already taken, with the ones wrong in the last try marked.
   * Untaken quizzes stay out, so practice cannot give away their answers.
   */
  app.get("/api/practice", requireUser, async (req, res) => {
    try {
      const [mine, has] = await Promise.all([openCourses(req.user!.id), featureGate(req.user!, "practice")]);
      const tries = await db
        .select({ lessonId: quizAttempts.lessonId, answers: quizAttempts.answers })
        .from(quizAttempts)
        .where(eq(quizAttempts.userId, req.user!.id))
        .orderBy(desc(quizAttempts.id));
      const last = new Map<number, number[]>();
      for (const t of tries) if (!last.has(t.lessonId)) last.set(t.lessonId, t.answers);

      res.json(
        mine.map((c) => {
          if (!has(c.id)) return { id: c.id, title: c.title, cover: c.cover, locked: true, untaken: 0, questions: [] };
          const quizzes = c.lessons.filter((l) => l.contentType.toLowerCase() === "quiz");
          return {
            id: c.id,
            title: c.title,
            cover: c.cover,
            locked: false,
            untaken: quizzes.filter((l) => !last.has(l.id)).length,
            questions: quizzes.flatMap((l) => {
              const picked = last.get(l.id);
              const list = picked && parseLessonQuizData(l)?.questions;
              if (!list) return [];
              return list.flatMap((q, i) => {
                const right = q.options?.find((o) => o.isCorrect);
                if (!right) return [];
                return [{
                  key: `${l.id}-${i}`,
                  quiz: l.title,
                  text: q.text,
                  options: q.options.map((o) => ({ id: o.id, text: o.text })),
                  rightId: right.id,
                  missed: picked[i] !== right.id,
                }];
              });
            }),
          };
        }),
      );
    } catch (error) {
      console.error("[study] practice", error);
      res.status(500).json({ message: "Could not load practice questions." });
    }
  });

  app.get("/api/study-plan", requireUser, async (req, res) => {
    try {
      const userId = req.user!.id;
      const [mine, has, plans, done] = await Promise.all([
        openCourses(userId),
        featureGate(req.user!, "studyplan"),
        db.select().from(studyPlans).where(eq(studyPlans.userId, userId)),
        db
          .select({
            lessonId: lessonProgress.lessonId,
            // The column has no time zone and is filled by the database clock, so let the database read it back
            at: sql<string>`(extract(epoch from ${lessonProgress.completedAt}::timestamptz) * 1000)::bigint`,
          })
          .from(lessonProgress)
          .where(eq(lessonProgress.userId, userId)),
      ]);
      const doneAt = new Map(done.map((d) => [d.lessonId, Number(d.at)]));
      res.json(
        mine.map((c) => {
          if (!has(c.id)) return { id: c.id, title: c.title, cover: c.cover, locked: true, total: 0, left: [], done: [], plan: null };
          const required = c.lessons.filter((l) => l.isRequired);
          const counted = required.length ? required : c.lessons; // the same lessons that make up course progress
          const plan = plans.find((p) => p.courseId === c.id);
          return {
            id: c.id,
            title: c.title,
            cover: c.cover,
            locked: false,
            total: counted.length,
            left: counted
              .filter((l) => !doneAt.has(l.id))
              .map(({ id, moduleId, title, contentType, duration }) => ({ id, moduleId, title, contentType, duration })),
            done: counted.flatMap((l) => (doneAt.has(l.id) ? [{ id: l.id, title: l.title, at: doneAt.get(l.id)! }] : [])),
            plan: plan ? { targetDate: plan.targetDate, days: plan.days } : null,
          };
        }),
      );
    } catch (error) {
      console.error("[study] plan", error);
      res.status(500).json({ message: "Could not load your study plan." });
    }
  });

  app.put("/api/study-plan/:courseId", requireUser, async (req, res) => {
    const parsed = planBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Pick a date and at least one day." });
    try {
      const userId = req.user!.id;
      const courseId = Number(req.params.courseId) || 0;
      const active = await storage.getEnrollmentsByUser(userId);
      if (!active.some((e) => e.courseId === courseId)) return res.status(403).json({ message: "You do not have this course." });
      if (!(await featureGate(req.user!, "studyplan"))(courseId)) return res.status(403).json({ message: notInPlan("studyplan") });
      const row = { targetDate: parsed.data.targetDate, days: Array.from(new Set(parsed.data.days)).sort() };
      await db
        .insert(studyPlans)
        .values({ userId, courseId, ...row })
        .onConflictDoUpdate({ target: [studyPlans.userId, studyPlans.courseId], set: row });
      res.json(row);
    } catch (error) {
      console.error("[study] save plan", error);
      res.status(500).json({ message: "Could not save your plan. Please try again." });
    }
  });

  app.delete("/api/study-plan/:courseId", requireUser, async (req, res) => {
    try {
      await db
        .delete(studyPlans)
        .where(and(eq(studyPlans.userId, req.user!.id), eq(studyPlans.courseId, Number(req.params.courseId) || 0)));
      res.json({ ok: true });
    } catch (error) {
      console.error("[study] delete plan", error);
      res.status(500).json({ message: "Could not remove your plan. Please try again." });
    }
  });
}
