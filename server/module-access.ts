/**
 * Which modules of a course a student can open.
 *
 *   - Paid (active package order)         → every module, always
 *   - A choice made for this one student  → exactly that (module_overrides; null list = every module)
 *   - Assigned directly by an admin       → every module
 *   - Otherwise                           → what the student's batches open, added together
 *                                           (batch_courses.module_ids; null list = every module)
 *
 * Progress counts only the modules a student can open, so finishing those is 100%.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { and, asc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import {
  accessGrants,
  batchCourses,
  batchEnrollments,
  batches,
  courses,
  enrollments,
  lessonProgress,
  lessons,
  moduleOverrides,
  modules,
  users,
} from "@shared/schema";

type Exec = Pick<typeof db, "select" | "insert" | "update" | "delete">;

export const activeGrant = or(isNull(accessGrants.expiresAt), gt(accessGrants.expiresAt, sql`now()`));

/** What a student's access routes and personal choice add up to. In every list, null = all modules. */
export async function moduleAccess(userId: number, courseId: number, exec: Exec = db) {
  const grants = await exec
    .select({ source: accessGrants.source, sourceId: accessGrants.sourceId })
    .from(accessGrants)
    .where(and(eq(accessGrants.userId, userId), eq(accessGrants.courseId, courseId), activeGrant));

  const paid = grants.some((g) => g.source === "package");
  const batchIds = grants.filter((g) => g.source === "batch").map((g) => g.sourceId);

  let inherited: number[] | null = null;
  if (!paid && batchIds.length > 0 && !grants.some((g) => g.source === "manual")) {
    const links = await exec
      .select({ batchId: batchCourses.batchId, moduleIds: batchCourses.moduleIds })
      .from(batchCourses)
      .where(and(eq(batchCourses.courseId, courseId), inArray(batchCourses.batchId, batchIds)));
    // Older batches keep their only course on the batch itself, with no link row: all modules.
    const allLinked = batchIds.every((id) => links.some((l) => l.batchId === id));
    if (allLinked && links.every((l) => l.moduleIds !== null)) {
      inherited = Array.from(new Set(links.flatMap((l) => l.moduleIds!)));
    }
  }

  const [override] = await exec
    .select({ moduleIds: moduleOverrides.moduleIds })
    .from(moduleOverrides)
    .where(and(eq(moduleOverrides.userId, userId), eq(moduleOverrides.courseId, courseId)));

  return {
    paid,
    inherited,
    override: override ?? null,
    allowed: paid ? null : override ? override.moduleIds : inherited,
  };
}

/** Test for one module: `const canOpen = await moduleGate(userId, courseId); canOpen(moduleId)`. */
export async function moduleGate(userId: number, courseId: number, exec: Exec = db) {
  const { allowed } = await moduleAccess(userId, courseId, exec);
  return (moduleId: number) => allowed === null || allowed.includes(moduleId);
}

/** Recounts a student's course progress over the modules they can open, and saves it on the enrollment. */
export async function recountProgress(userId: number, courseId: number, exec: Exec = db): Promise<number> {
  const canOpen = await moduleGate(userId, courseId, exec);
  const all = await exec
    .select({ id: lessons.id, moduleId: lessons.moduleId, isRequired: lessons.isRequired })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(eq(modules.courseId, courseId));
  const open = all.filter((l) => canOpen(l.moduleId));
  if (open.length === 0) return 0;

  const required = open.filter((l) => l.isRequired);
  const counted = required.length > 0 ? required : open;
  const done = new Set(
    (
      await exec
        .select({ lessonId: lessonProgress.lessonId })
        .from(lessonProgress)
        .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.courseId, courseId)))
    ).map((p) => p.lessonId),
  );
  const progress = Math.round((counted.filter((l) => done.has(l.id)).length / counted.length) * 100);

  await exec
    .update(enrollments)
    .set({ progress, completedAt: progress === 100 ? new Date() : null })
    .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));
  return progress;
}

/**
 * Recounts after a student's access routes changed, but only where some modules are restricted;
 * everywhere else the set of modules, and so the progress, cannot have changed.
 */
export async function recountIfRestricted(userId: number, courseId: number, exec: Exec) {
  const [batchRule] = await exec
    .select({ id: batchCourses.id })
    .from(batchCourses)
    .where(and(eq(batchCourses.courseId, courseId), isNotNull(batchCourses.moduleIds)))
    .limit(1);
  const [ownRule] = await exec
    .select({ userId: moduleOverrides.userId })
    .from(moduleOverrides)
    .where(and(eq(moduleOverrides.userId, userId), eq(moduleOverrides.courseId, courseId)));
  if (batchRule || ownRule) await recountProgress(userId, courseId, exec);
}

// ---------- Admin routes ----------

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const idList = z.array(z.number().int().positive()).min(1, "Pick at least one module").max(500);
const batchBody = z.object({ courseId: z.number().int().positive(), moduleIds: idList.nullable() });
const studentBody = z.object({
  courseId: z.number().int().positive(),
  mode: z.enum(["inherit", "all", "pick"]),
  moduleIds: idList.optional(),
});

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const role = req.isAuthenticated() ? req.user!.role : null;
  if (role === "admin" || role === "superadmin") return next();
  res.status(403).json({ message: "Only admins can change module access." });
}

function fail(res: Response, error: unknown) {
  if (error instanceof HttpError) return res.status(error.status).json({ message: error.message });
  if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0]?.message ?? "Invalid request" });
  console.error("[module-access]", error);
  res.status(500).json({ message: "Could not update module access. Please try again." });
}

async function modulesOf(courseIds: number[]) {
  if (courseIds.length === 0) return [];
  return db
    .select({
      id: modules.id,
      title: modules.title,
      courseId: modules.courseId,
      lessonCount: sql<number>`(select count(*)::int from lessons l where l.module_id = modules.id)`,
    })
    .from(modules)
    .where(inArray(modules.courseId, courseIds))
    .orderBy(asc(modules.order), asc(modules.id));
}

/** Cleans a picked list; everything picked means "all", so modules added later open too. */
async function checkedModules(courseId: number, picked: number[]) {
  const own = (await modulesOf([courseId])).map((m) => m.id);
  const ids = Array.from(new Set(picked));
  if (ids.some((id) => !own.includes(id))) throw new HttpError(400, "Some of these modules are not in this course.");
  return ids.length === own.length ? null : ids;
}

async function ownBatch(req: Request) {
  const [batch] = await db.select().from(batches).where(eq(batches.id, Number(req.params.id) || 0));
  if (!batch || batch.tenantId !== req.user!.tenantId) throw new HttpError(404, "Batch not found");
  return batch;
}

async function ownStudent(req: Request) {
  const [student] = await db.select().from(users).where(eq(users.id, Number(req.params.id) || 0));
  if (!student || student.tenantId !== req.user!.tenantId) throw new HttpError(404, "Student not found");
  return student;
}

export function registerModuleAccessRoutes(app: Express) {
  app.get("/api/admin/batches/:id/modules", requireAdmin, async (req, res) => {
    try {
      const batch = await ownBatch(req);
      const links = await db.select().from(batchCourses).where(eq(batchCourses.batchId, batch.id)).orderBy(asc(batchCourses.id));
      const rows = links.length ? links : [{ courseId: batch.courseId, moduleIds: null }];
      const all = await modulesOf(rows.map((r) => r.courseId));
      res.json(
        rows.map((r) => ({
          courseId: r.courseId,
          moduleIds: r.moduleIds,
          modules: all.filter((m) => m.courseId === r.courseId),
        })),
      );
    } catch (error) {
      fail(res, error);
    }
  });

  app.put("/api/admin/batches/:id/modules", requireAdmin, async (req, res) => {
    try {
      const batch = await ownBatch(req);
      const { courseId, moduleIds } = batchBody.parse(req.body);
      const ids = moduleIds && (await checkedModules(courseId, moduleIds));
      await db.transaction(async (tx) => {
        const updated = await tx
          .update(batchCourses)
          .set({ moduleIds: ids })
          .where(and(eq(batchCourses.batchId, batch.id), eq(batchCourses.courseId, courseId)))
          .returning({ id: batchCourses.id });
        if (updated.length === 0) {
          if (batch.courseId !== courseId) throw new HttpError(400, "This course is not in the batch.");
          await tx.insert(batchCourses).values({ batchId: batch.id, courseId, moduleIds: ids });
        }
        const members = await tx
          .select({ userId: batchEnrollments.userId })
          .from(batchEnrollments)
          .where(eq(batchEnrollments.batchId, batch.id));
        for (const m of members) await recountProgress(m.userId, courseId, tx);
      });
      res.json({ courseId, moduleIds: ids });
    } catch (error) {
      fail(res, error);
    }
  });

  app.get("/api/admin/students/:id/modules", requireAdmin, async (req, res) => {
    try {
      const student = await ownStudent(req);
      const rows = await db
        .select({ courseId: enrollments.courseId })
        .from(enrollments)
        .where(
          and(
            eq(enrollments.userId, student.id),
            or(isNull(enrollments.accessExpiresAt), gt(enrollments.accessExpiresAt, sql`now()`)),
          ),
        );
      const all = await modulesOf(rows.map((r) => r.courseId));
      const out = [];
      for (const { courseId } of rows) {
        const { paid, inherited, override, allowed } = await moduleAccess(student.id, courseId);
        out.push({
          courseId,
          paid,
          inherited,
          allowed,
          mode: !override ? "inherit" : override.moduleIds === null ? "all" : "pick",
          modules: all.filter((m) => m.courseId === courseId),
        });
      }
      res.json(out);
    } catch (error) {
      fail(res, error);
    }
  });

  app.put("/api/admin/students/:id/modules", requireAdmin, async (req, res) => {
    try {
      const student = await ownStudent(req);
      const { courseId, mode, moduleIds } = studentBody.parse(req.body);
      const [course] = await db.select().from(courses).where(eq(courses.id, courseId));
      if (!course || course.tenantId !== student.tenantId) throw new HttpError(404, "Course not found");
      if (mode === "pick" && !moduleIds) throw new HttpError(400, "Pick at least one module");
      const ids = mode === "pick" ? await checkedModules(courseId, moduleIds!) : null;

      await db.transaction(async (tx) => {
        const [enrolled] = await tx
          .select({ id: enrollments.id })
          .from(enrollments)
          .where(and(eq(enrollments.userId, student.id), eq(enrollments.courseId, courseId)));
        if (!enrolled) throw new HttpError(400, "This student does not have the course.");
        if (mode !== "inherit" && (await moduleAccess(student.id, courseId, tx)).paid) {
          throw new HttpError(409, "This course is paid for, so every module stays open.");
        }
        if (mode === "inherit") {
          await tx
            .delete(moduleOverrides)
            .where(and(eq(moduleOverrides.userId, student.id), eq(moduleOverrides.courseId, courseId)));
        } else {
          const row = { moduleIds: ids, updatedBy: req.user!.id, updatedAt: new Date() };
          await tx
            .insert(moduleOverrides)
            .values({ userId: student.id, courseId, ...row })
            .onConflictDoUpdate({ target: [moduleOverrides.userId, moduleOverrides.courseId], set: row });
        }
        await recountProgress(student.id, courseId, tx);
      });
      res.json({ courseId, mode, moduleIds: ids });
    } catch (error) {
      fail(res, error);
    }
  });
}
