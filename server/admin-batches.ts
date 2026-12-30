/** The admin's list of batches, with what the page shows about each: teacher, courses, students and how far they are. */
import type { Express } from "express";
import { and, asc, eq } from "drizzle-orm";
import { batchCourses, batchEnrollments, batches, courses, enrollments, users } from "@shared/schema";
import { db } from "./db";
import { requireAdmin } from "./guards";

const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0);

async function adminBatches(tenantId: number) {
  const mine = eq(batches.tenantId, tenantId);
  const [list, linked, titles, members] = await Promise.all([
    db
      .select({ batch: batches, firstName: users.firstName, lastName: users.lastName })
      .from(batches)
      .leftJoin(users, and(eq(users.id, batches.trainerId), eq(users.tenantId, tenantId)))
      .where(mine)
      .orderBy(asc(batches.id)),
    db
      .select({ batchId: batchCourses.batchId, courseId: batchCourses.courseId })
      .from(batchCourses)
      .innerJoin(batches, eq(batches.id, batchCourses.batchId))
      .where(mine)
      .orderBy(asc(batchCourses.id)),
    db.select({ id: courses.id, title: courses.title, thumbnail: courses.thumbnail }).from(courses).where(eq(courses.tenantId, tenantId)),
    // One line for each course a member has; progress is null when they have none.
    db
      .select({
        batchId: batchEnrollments.batchId, id: users.id, firstName: users.firstName, lastName: users.lastName, photo: users.profilePhoto,
        courseId: enrollments.courseId, progress: enrollments.progress,
      })
      .from(batchEnrollments)
      .innerJoin(batches, eq(batches.id, batchEnrollments.batchId))
      .innerJoin(users, and(eq(users.id, batchEnrollments.userId), eq(users.tenantId, tenantId), eq(users.role, "student")))
      .leftJoin(enrollments, eq(enrollments.userId, users.id))
      .where(mine)
      .orderBy(asc(users.firstName), asc(users.id)),
  ]);
  const course = new Map(titles.map((c) => [c.id, c]));

  return list.map(({ batch: b, firstName, lastName }) => {
    const ids = linked.filter((l) => l.batchId === b.id).map((l) => l.courseId);
    const courseIds = ids.length ? ids : [b.courseId];
    const students = new Map<number, { id: number; name: string; photo: string | null; done: Map<number, number> }>();
    for (const m of members) {
      if (m.batchId !== b.id) continue;
      const s = students.get(m.id) ?? { id: m.id, name: `${m.firstName} ${m.lastName}`.trim(), photo: m.photo, done: new Map() };
      if (m.courseId !== null) s.done.set(m.courseId, Math.max(0, Math.min(100, m.progress ?? 0)));
      students.set(m.id, s);
    }
    return {
      id: b.id, name: b.name, batchCode: b.batchCode, courseId: b.courseId, trainerId: b.trainerId, startDate: b.startDate, endDate: b.endDate,
      batchTime: b.batchTime, description: b.description, features: b.features, isActive: b.isActive,
      courseIds,
      courses: courseIds.flatMap((id) => course.get(id) ?? []),
      teacher: firstName ? `${firstName} ${lastName ?? ""}`.trim() : null,
      students: Array.from(students.values())
        .map(({ done, ...s }) => ({ ...s, progress: average(courseIds.map((id) => done.get(id) ?? 0)) }))
        .sort((x, y) => y.progress - x.progress),
    };
  });
}

export function registerAdminBatchRoutes(app: Express) {
  app.get("/api/admin/batches", requireAdmin, async (req, res) => {
    try {
      res.json(await adminBatches(req.user!.tenantId));
    } catch (error) {
      console.error("[admin-batches]", error);
      res.status(500).json({ message: "The batches did not load. Please try again." });
    }
  });
}
