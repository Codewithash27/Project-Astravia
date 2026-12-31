/**
 * Announcements an admin writes, and the notifications every student gets
 * (announcements, new exams, graded exams, replies in Discussions).
 */
import type { Express, Response } from "express";
import { and, asc, count, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { announcements, batchEnrollments, batches, courses, enrollments, notifications, users, type Exam } from "@shared/schema";
import { db } from "./db";
import { requireAdmin, requireUser } from "./guards";

type Note = Pick<typeof notifications.$inferInsert, "kind" | "title" | "body" | "link" | "announcementId">;
type Exec = Pick<typeof db, "select" | "insert">;

export async function notify(userIds: number[], note: Note, exec: Exec = db) {
  const ids = Array.from(new Set(userIds));
  // Large groups go in parts: one insert has a limit on how many values it can carry
  for (let i = 0; i < ids.length; i += 1000) {
    await exec.insert(notifications).values(ids.slice(i, i + 1000).map((userId) => ({ ...note, userId })));
  }
}

/** Students of this tenant in the whole platform, one batch or one course (ended access left out). */
async function studentsIn(tenantId: number, audience: "all" | "batch" | "course", targetId: number | null): Promise<number[]> {
  const student = and(eq(users.tenantId, tenantId), eq(users.role, "student"));
  if (audience === "all") return (await db.select({ id: users.id }).from(users).where(student)).map((u) => u.id);
  if (audience === "batch") {
    const rows = await db
      .select({ id: users.id })
      .from(batchEnrollments)
      .innerJoin(users, eq(users.id, batchEnrollments.userId))
      .where(and(student, eq(batchEnrollments.batchId, targetId!)));
    return rows.map((u) => u.id);
  }
  const rows = await db
    .select({ id: users.id })
    .from(enrollments)
    .innerJoin(users, eq(users.id, enrollments.userId))
    .where(
      and(student, eq(enrollments.courseId, targetId!), or(isNull(enrollments.accessExpiresAt), gt(enrollments.accessExpiresAt, sql`now()`))),
    );
  return rows.map((u) => u.id);
}

/** Side messages must never break the action that caused them. */
const quietly = (what: string, work: Promise<unknown>) => work.catch((error) => console.error(`[notifications] ${what}`, error));

export function notifyNewExam(exam: Exam, courseTitle: string) {
  if (!exam.acceptingResponses) return;
  return quietly("new exam", (async () => {
    const ids = await studentsIn(exam.tenantId, exam.batchId ? "batch" : "course", exam.batchId ?? exam.courseId);
    await notify(ids, { kind: "exam", title: `New exam: ${exam.title}`, body: courseTitle, link: "/student/upcoming-exams" });
  })());
}

export function notifyGraded(userId: number, examTitle: string) {
  return quietly("graded", notify([userId], {
    kind: "result", title: `Your exam is graded: ${examTitle}`, body: "Open your results to read the feedback.", link: "/student/results",
  }));
}

const announcementBody = z
  .object({
    title: z.string().trim().min(3, "Write a title of at least 3 letters").max(120, "Keep the title under 120 letters"),
    body: z.string().trim().min(3, "Write the message").max(2000, "Keep the message under 2000 letters"),
    audience: z.enum(["all", "batch", "course"]),
    targetId: z.number().int().positive().nullish(),
  })
  .refine((a) => a.audience === "all" || a.targetId, "Pick who should get it");

const fail = (res: Response, what: string, error: unknown) => {
  console.error(`[notifications] ${what}`, error);
  res.status(500).json({ message: "Something went wrong. Please try again." });
};

export function registerNotificationRoutes(app: Express) {
  app.get("/api/notifications", requireUser, async (req, res) => {
    try {
      const rows = await db
        .select({
          id: notifications.id, kind: notifications.kind, title: notifications.title, body: notifications.body,
          link: notifications.link, readAt: notifications.readAt, createdAt: notifications.createdAt,
          audience: announcements.audience, batchName: batches.name, courseTitle: courses.title,
          first: users.firstName, last: users.lastName, photo: users.profilePhoto,
        })
        .from(notifications)
        .leftJoin(announcements, eq(announcements.id, notifications.announcementId))
        .leftJoin(batches, and(eq(announcements.audience, "batch"), eq(batches.id, announcements.targetId)))
        .leftJoin(courses, and(eq(announcements.audience, "course"), eq(courses.id, announcements.targetId)))
        .leftJoin(users, eq(users.id, announcements.createdBy))
        .where(eq(notifications.userId, req.user!.id))
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(100);
      res.json(
        rows.map(({ audience, batchName, courseTitle, first, last, photo, ...n }) => ({
          ...n,
          from: audience ? { name: `${first ?? ""} ${last ?? ""}`.trim(), photo, to: batchName ?? courseTitle ?? "all students" } : null,
        })),
      );
    } catch (error) {
      fail(res, "list", error);
    }
  });

  app.get("/api/notifications/unread", requireUser, async (req, res) => {
    try {
      const [row] = await db
        .select({ count: count() })
        .from(notifications)
        .where(and(eq(notifications.userId, req.user!.id), isNull(notifications.readAt)));
      res.json(row);
    } catch (error) {
      fail(res, "unread", error);
    }
  });

  /** Marks one, or everything up to the newest one on screen, so a later one stays new. */
  app.post("/api/notifications/read", requireUser, async (req, res) => {
    const { id, upTo } = req.body ?? {};
    if (!Number.isInteger(id ?? upTo)) return res.status(400).json({ message: "Unknown notification" });
    try {
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.userId, req.user!.id), isNull(notifications.readAt), id ? eq(notifications.id, id) : lte(notifications.id, upTo)));
      res.json({ ok: true });
    } catch (error) {
      fail(res, "read", error);
    }
  });

  app.get("/api/admin/announcements", requireAdmin, async (req, res) => {
    try {
      const rows = await db
        .select({
          id: announcements.id, title: announcements.title, body: announcements.body, audience: announcements.audience,
          createdAt: announcements.createdAt, batchName: batches.name, courseTitle: courses.title,
          byFirst: users.firstName, byLast: users.lastName, photo: users.profilePhoto,
        })
        .from(announcements)
        .leftJoin(batches, and(eq(announcements.audience, "batch"), eq(batches.id, announcements.targetId)))
        .leftJoin(courses, and(eq(announcements.audience, "course"), eq(courses.id, announcements.targetId)))
        .leftJoin(users, eq(users.id, announcements.createdBy))
        .where(eq(announcements.tenantId, req.user!.tenantId))
        .orderBy(desc(announcements.id))
        .limit(100);
      const reach = rows.length
        ? await db
            .select({ id: notifications.announcementId, sent: count(), read: count(notifications.readAt) })
            .from(notifications)
            .where(inArray(notifications.announcementId, rows.map((r) => r.id)))
            .groupBy(notifications.announcementId)
        : [];
      res.json(
        rows.map(({ batchName, courseTitle, byFirst, byLast, ...a }) => {
          const r = reach.find((x) => x.id === a.id);
          const target = a.audience === "all" ? "All students" : batchName ?? courseTitle ?? (a.audience === "batch" ? "Deleted batch" : "Deleted course");
          return { ...a, target, by: `${byFirst ?? ""} ${byLast ?? ""}`.trim(), sent: r?.sent ?? 0, read: r?.read ?? 0 };
        }),
      );
    } catch (error) {
      fail(res, "announcements", error);
    }
  });

  /** Who would get an announcement, shown while it is being written. */
  app.get("/api/admin/announcements/audience", requireAdmin, async (req, res) => {
    const to = z.object({ audience: z.enum(["all", "batch", "course"]), targetId: z.coerce.number().int().positive().optional() }).safeParse(req.query);
    if (!to.success || (to.data.audience !== "all" && !to.data.targetId)) return res.status(400).json({ message: "Pick who should get it" });
    try {
      const ids = await studentsIn(req.user!.tenantId, to.data.audience, to.data.targetId ?? null);
      if (!ids.length) return res.json([]);
      const rows = await db
        .select({ id: users.id, first: users.firstName, last: users.lastName, photo: users.profilePhoto })
        .from(users)
        .where(inArray(users.id, ids))
        .orderBy(asc(users.firstName));
      res.json(rows.map(({ first, last, ...r }) => ({ ...r, name: `${first} ${last}`.trim() })));
    } catch (error) {
      fail(res, "audience", error);
    }
  });

  app.post("/api/admin/announcements", requireAdmin, async (req, res) => {
    const parsed = announcementBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.errors[0].message });
    const { title, body, audience } = parsed.data;
    const targetId = audience === "all" ? null : parsed.data.targetId!;
    const tenantId = req.user!.tenantId;
    try {
      if (targetId) {
        const table = audience === "batch" ? batches : courses;
        const [own] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, targetId), eq(table.tenantId, tenantId)));
        if (!own) return res.status(404).json({ message: audience === "batch" ? "Batch not found" : "Course not found" });
      }
      const ids = await studentsIn(tenantId, audience, targetId);
      if (ids.length === 0) return res.status(400).json({ message: "No students there yet, so nobody would get this." });
      await db.transaction(async (tx) => {
        const [a] = await tx.insert(announcements).values({ tenantId, title, body, audience, targetId, createdBy: req.user!.id }).returning();
        await notify(ids, { kind: "announcement", title, body, link: null, announcementId: a.id }, tx);
      });
      res.status(201).json({ sent: ids.length });
    } catch (error) {
      fail(res, "send", error);
    }
  });

  /** Everyone who got it, the ones who have not opened it first. */
  app.get("/api/admin/announcements/:id/readers", requireAdmin, async (req, res) => {
    try {
      const rows = await db
        .select({ id: users.id, first: users.firstName, last: users.lastName, photo: users.profilePhoto, readAt: notifications.readAt })
        .from(notifications)
        .innerJoin(announcements, eq(announcements.id, notifications.announcementId))
        .innerJoin(users, eq(users.id, notifications.userId))
        .where(and(eq(announcements.id, Number(req.params.id) || 0), eq(announcements.tenantId, req.user!.tenantId)))
        .orderBy(sql`${notifications.readAt} desc nulls first`, asc(users.firstName));
      res.json(rows.map(({ first, last, ...r }) => ({ ...r, name: `${first} ${last}`.trim() })));
    } catch (error) {
      fail(res, "readers", error);
    }
  });

  /** Takes the announcement back from everyone who got it. */
  app.delete("/api/admin/announcements/:id", requireAdmin, async (req, res) => {
    try {
      const gone = await db.transaction(async (tx) => {
        const [a] = await tx
          .delete(announcements)
          .where(and(eq(announcements.id, Number(req.params.id) || 0), eq(announcements.tenantId, req.user!.tenantId)))
          .returning({ id: announcements.id });
        if (a) await tx.delete(notifications).where(eq(notifications.announcementId, a.id));
        return a;
      });
      if (!gone) return res.status(404).json({ message: "Announcement not found" });
      res.json({ ok: true });
    } catch (error) {
      fail(res, "delete", error);
    }
  });
}
