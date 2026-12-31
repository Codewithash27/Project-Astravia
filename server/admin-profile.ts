/** What the admin's own profile shows besides the account: the size of the school and what they did last. */
import type { Express } from "express";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { announcements, batches, courses, notifications, users } from "@shared/schema";
import { db, pool } from "./db";
import { requireAdmin } from "./guards";

const WORK = 4;

async function adminProfile(me: { id: number; tenantId: number }) {
  const [[students], [allCourses], [allBatches], myBatches, news] = await Promise.all([
    db.select({ n: count() }).from(users).where(and(eq(users.tenantId, me.tenantId), eq(users.role, "student"))),
    db.select({ n: count() }).from(courses).where(eq(courses.tenantId, me.tenantId)),
    db.select({ n: count() }).from(batches).where(eq(batches.tenantId, me.tenantId)),
    db
      .select({ id: batches.id, title: batches.name, at: batches.createdAt })
      .from(batches)
      .where(and(eq(batches.tenantId, me.tenantId), eq(batches.createdBy, me.id)))
      .orderBy(desc(batches.createdAt))
      .limit(WORK),
    db
      .select({ id: announcements.id, title: announcements.title, at: announcements.createdAt })
      .from(announcements)
      .where(and(eq(announcements.tenantId, me.tenantId), eq(announcements.createdBy, me.id)))
      .orderBy(desc(announcements.createdAt))
      .limit(WORK),
  ]);
  const reach = news.length
    ? await db
        .select({ id: notifications.announcementId, sent: count(), read: count(notifications.readAt) })
        .from(notifications)
        .where(inArray(notifications.announcementId, news.map((a) => a.id)))
        .groupBy(notifications.announcementId)
    : [];
  const work = [
    ...myBatches.map((b) => ({ ...b, kind: "batch" as const })),
    ...news.map((a) => {
      const r = reach.find((x) => x.id === a.id);
      return { ...a, kind: "news" as const, sent: r?.sent ?? 0, read: r?.read ?? 0 };
    }),
  ];
  return {
    students: students.n,
    courses: allCourses.n,
    batches: allBatches.n,
    work: work.sort((a, b) => +b.at - +a.at).slice(0, WORK),
  };
}

export function registerAdminProfileRoutes(app: Express) {
  app.get("/api/admin/profile", requireAdmin, async (req, res) => {
    try {
      res.json(await adminProfile(req.user!));
    } catch (error) {
      console.error("[admin-profile]", error);
      res.status(500).json({ message: "Your work did not load. Please try again." });
    }
  });

  // Ends every sign-in of this admin except the one that asks.
  app.post("/api/admin/profile/sign-out-others", requireAdmin, async (req, res) => {
    try {
      const gone = await pool.query(`DELETE FROM session WHERE sess->'passport'->>'user' = $1 AND sid <> $2`, [String(req.user!.id), req.sessionID]);
      res.json({ ended: gone.rowCount ?? 0 });
    } catch (error) {
      console.error("[admin-profile]", error);
      res.status(500).json({ message: "The other devices could not be signed out. Please try again." });
    }
  });
}
