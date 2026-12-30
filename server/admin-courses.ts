/** The admin's list of courses, with what the page shows about each: teacher, modules, students and how far they are. */
import type { Express } from "express";
import { and, asc, desc, eq } from "drizzle-orm";
import { courses, enrollments, lessonProgress, lessons, modules, users } from "@shared/schema";
import { db } from "./db";
import { requireAdmin } from "./guards";

const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

async function adminCourses(tenantId: number) {
  const mine = eq(courses.tenantId, tenantId);
  const [list, parts, enrolled, done] = await Promise.all([
    db
      .select({
        id: courses.id, title: courses.title, description: courses.description, category: courses.category, difficulty: courses.difficulty,
        duration: courses.duration, thumbnail: courses.thumbnail, firstName: users.firstName, lastName: users.lastName,
      })
      .from(courses)
      .leftJoin(users, and(eq(users.id, courses.instructorId), eq(users.tenantId, tenantId)))
      .where(mine)
      .orderBy(asc(courses.id)),
    db
      .select({ id: modules.id, courseId: modules.courseId, title: modules.title, lessonId: lessons.id, isRequired: lessons.isRequired })
      .from(modules)
      .innerJoin(courses, eq(courses.id, modules.courseId))
      .leftJoin(lessons, eq(lessons.moduleId, modules.id))
      .where(mine)
      .orderBy(asc(modules.order), asc(modules.id)),
    db
      .select({ courseId: enrollments.courseId, id: users.id, firstName: users.firstName, lastName: users.lastName, photo: users.profilePhoto, progress: enrollments.progress })
      .from(enrollments)
      .innerJoin(courses, eq(courses.id, enrollments.courseId))
      .innerJoin(users, eq(users.id, enrollments.userId))
      .where(and(mine, eq(users.tenantId, tenantId), eq(users.role, "student")))
      .orderBy(desc(enrollments.progress), asc(users.firstName)),
    // Joined to the lesson and to the enrolment, so a removed lesson or student is not counted.
    db
      .selectDistinct({ userId: lessonProgress.userId, lessonId: lessons.id, moduleId: lessons.moduleId })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessons.id, lessonProgress.lessonId))
      .innerJoin(modules, eq(modules.id, lessons.moduleId))
      .innerJoin(courses, eq(courses.id, modules.courseId))
      .innerJoin(enrollments, and(eq(enrollments.courseId, courses.id), eq(enrollments.userId, lessonProgress.userId)))
      .innerJoin(users, and(eq(users.id, lessonProgress.userId), eq(users.tenantId, tenantId), eq(users.role, "student")))
      .where(and(mine, eq(lessonProgress.completed, true))),
  ]);

  // As everywhere in the app, only the lessons a student must do are counted; a module with none of those counts them all.
  const strict = new Set(parts.filter((p) => p.isRequired).map((p) => p.id));
  const counted = new Set(parts.filter((p) => p.isRequired || !strict.has(p.id)).map((p) => p.lessonId));
  const doneIn = new Map<number, number>();
  for (const d of done) if (counted.has(d.lessonId)) doneIn.set(d.moduleId, (doneIn.get(d.moduleId) ?? 0) + 1);

  return list.map(({ firstName, lastName, ...c }) => {
    const students = enrolled
      .filter((e) => e.courseId === c.id)
      .map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`.trim(), photo: e.photo, progress: Math.max(0, Math.min(100, e.progress)) }));
    const byModule = new Map<number, { id: number; title: string; lessons: number }>();
    for (const p of parts) {
      if (p.courseId !== c.id) continue;
      const m = byModule.get(p.id) ?? { id: p.id, title: p.title, lessons: 0 };
      if (p.lessonId && counted.has(p.lessonId)) m.lessons++;
      byModule.set(p.id, m);
    }
    return {
      ...c,
      teacher: firstName ? `${firstName} ${lastName ?? ""}`.trim() : null,
      average: average(students.map((s) => s.progress)),
      modules: Array.from(byModule.values()).map((m) => {
        const all = m.lessons * students.length;
        return { id: m.id, title: m.title, progress: all ? Math.round(((doneIn.get(m.id) ?? 0) / all) * 100) : 0 };
      }),
      students,
    };
  });
}

export function registerAdminCourseRoutes(app: Express) {
  app.get("/api/admin/courses", requireAdmin, async (req, res) => {
    try {
      res.json(await adminCourses(req.user!.tenantId));
    } catch (error) {
      console.error("[admin-courses]", error);
      res.status(500).json({ message: "The courses did not load. Please try again." });
    }
  });
}
