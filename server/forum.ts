/** Discussions: students ask inside a course they have; classmates and teachers answer. */
import type { Express, NextFunction, Request, Response } from "express";
import { and, asc, count, desc, eq, inArray, isNull, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { courses, forumReplies, forumThreads, notifications, users } from "@shared/schema";
import { db } from "./db";
import { isStaff, requireAdmin, requireUser } from "./guards";
import { notify } from "./notifications";
import { storage } from "./storage";

const text = (max: number, empty: string) => z.string().trim().min(2, empty).max(max, `Keep it under ${max} letters`);
const threadBody = z.object({
  courseId: z.number().int().positive(),
  title: text(150, "Write your question in one line"),
  body: text(5000, "Add a few details"),
});
const replyBody = z.object({ body: text(5000, "Write a reply first") });
const answerBody = z.object({ replyId: z.number().int().positive().nullable() });

const author = { id: users.id, firstName: users.firstName, lastName: users.lastName, role: users.role, photo: users.profilePhoto };
type Author = { id: number; firstName: string; lastName: string; role: string; photo: string | null } | null;
const showAuthor = (u: Author) => ({
  id: u?.id ?? null,
  name: u ? `${u.firstName} ${u.lastName}`.trim() || "Student" : "Deleted user",
  photo: u?.photo ?? null,
  teacher: isStaff(u ?? undefined),
});

/** Courses whose discussions this person can read and write. */
async function myCourses(user: Express.User) {
  const all = await db.select({ id: courses.id, title: courses.title }).from(courses).where(eq(courses.tenantId, user.tenantId)).orderBy(asc(courses.title));
  if (isStaff(user)) return all;
  const own = new Set((await storage.getEnrollmentsByUser(user.id)).map((e) => e.courseId));
  return all.filter((c) => own.has(c.id));
}

/** The thread, or null when it does not exist or is not theirs to see. */
async function openThread(req: Request) {
  const [thread] = await db.select().from(forumThreads).where(eq(forumThreads.id, Number(req.params.id) || 0));
  if (!thread) return null;
  return (await myCourses(req.user!)).some((c) => c.id === thread.courseId) ? thread : null;
}

/** Ten posts in ten minutes is plenty for a person and too few for a script. */
const posts = new Map<number, number[]>();
function slowDown(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  const recent = (posts.get(req.user!.id) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 10 && !isStaff(req.user)) return res.status(429).json({ message: "You are posting very fast. Please wait a few minutes." });
  posts.set(req.user!.id, [...recent, now]);
  next();
}

const wrap = (work: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response) =>
  work(req, res).catch((error) => {
    if (error instanceof z.ZodError) return res.status(400).json({ message: error.errors[0].message });
    console.error("[forum]", error);
    res.status(500).json({ message: "Something went wrong. Please try again." });
  });
const missing = (res: Response) => res.status(404).json({ message: "This question is no longer here." });

/** Not marked answered, and no teacher has replied yet. */
const waiting = and(
  isNull(forumThreads.answerId),
  notExists(
    db
      .select({ one: sql`1` })
      .from(forumReplies)
      .innerJoin(users, eq(users.id, forumReplies.userId))
      .where(and(eq(forumReplies.threadId, forumThreads.id), inArray(users.role, ["admin", "superadmin"]))),
  ),
);

export async function questionsWaiting(tenantId: number) {
  const [row] = await db
    .select({ count: count() })
    .from(forumThreads)
    .innerJoin(courses, eq(courses.id, forumThreads.courseId))
    .where(and(eq(courses.tenantId, tenantId), waiting));
  return row.count;
}

export function registerForumRoutes(app: Express) {
  app.get("/api/forum", requireUser, wrap(async (req, res) => {
    const mine = await myCourses(req.user!);
    if (mine.length === 0) return res.json({ courses: [], threads: [] });
    const rows = await db
      .select({
        id: forumThreads.id, courseId: forumThreads.courseId, title: forumThreads.title,
        excerpt: sql<string>`left(${forumThreads.body}, 220)`,
        answered: sql<boolean>`${forumThreads.answerId} is not null`,
        waiting: sql<boolean>`${waiting}`,
        replies: sql<number>`(select count(*)::int from forum_replies r where r.thread_id = ${forumThreads.id})`,
        lastActivityAt: forumThreads.lastActivityAt,
        author,
      })
      .from(forumThreads)
      .leftJoin(users, eq(users.id, forumThreads.userId))
      .where(inArray(forumThreads.courseId, mine.map((c) => c.id)))
      .orderBy(desc(forumThreads.lastActivityAt))
      .limit(300);
    res.json({ courses: mine, threads: rows.map((t) => ({ ...t, author: showAuthor(t.author) })) });
  }));

  /** Menu badge for teachers. */
  app.get("/api/forum/waiting", requireAdmin, wrap(async (req, res) => {
    res.json({ count: await questionsWaiting(req.user!.tenantId) });
  }));

  app.get("/api/forum/:id", requireUser, wrap(async (req, res) => {
    const thread = await openThread(req);
    if (!thread) return missing(res);
    const [[by], [course], replies] = await Promise.all([
      db.select(author).from(users).where(eq(users.id, thread.userId)),
      db.select({ title: courses.title }).from(courses).where(eq(courses.id, thread.courseId)),
      db
        .select({ id: forumReplies.id, body: forumReplies.body, createdAt: forumReplies.createdAt, author })
        .from(forumReplies)
        .leftJoin(users, eq(users.id, forumReplies.userId))
        .where(eq(forumReplies.threadId, thread.id))
        .orderBy(asc(forumReplies.id)),
    ]);
    res.json({
      id: thread.id, courseId: thread.courseId, title: thread.title, body: thread.body, answerId: thread.answerId, createdAt: thread.createdAt,
      courseTitle: course.title, author: showAuthor(by ?? null),
      replies: replies.map((r) => ({ ...r, author: showAuthor(r.author) })),
    });
  }));

  app.post("/api/forum", requireUser, slowDown, wrap(async (req, res) => {
    const data = threadBody.parse(req.body);
    if (!(await myCourses(req.user!)).some((c) => c.id === data.courseId)) {
      return res.status(403).json({ message: "You can only ask in your own courses." });
    }
    const [thread] = await db.insert(forumThreads).values({ ...data, userId: req.user!.id }).returning({ id: forumThreads.id });
    res.status(201).json(thread);
  }));

  app.post("/api/forum/:id/replies", requireUser, slowDown, wrap(async (req, res) => {
    const { body } = replyBody.parse(req.body);
    const thread = await openThread(req);
    if (!thread) return missing(res);
    const me = req.user!;
    await db.transaction(async (tx) => {
      await tx.insert(forumReplies).values({ threadId: thread.id, userId: me.id, body });
      await tx.update(forumThreads).set({ lastActivityAt: new Date() }).where(eq(forumThreads.id, thread.id));
      const [asker] = await tx.select({ role: users.role }).from(users).where(eq(users.id, thread.userId));
      if (thread.userId !== me.id && asker?.role === "student") {
        // A busy question gives one unread line, not one per reply
        const link = `/discussions/${thread.id}`;
        await tx
          .delete(notifications)
          .where(and(eq(notifications.userId, thread.userId), eq(notifications.link, link), isNull(notifications.readAt)));
        await notify(
          [thread.userId],
          {
            kind: "reply",
            title: `${isStaff(me) ? "Your teacher" : me.firstName} replied to your question`,
            body: thread.title,
            link,
          },
          tx,
        );
      }
    });
    res.status(201).json({ ok: true });
  }));

  /** The asker or a teacher marks the reply that solved it; null clears the mark. */
  app.post("/api/forum/:id/answer", requireUser, wrap(async (req, res) => {
    const { replyId } = answerBody.parse(req.body);
    const thread = await openThread(req);
    if (!thread) return missing(res);
    if (thread.userId !== req.user!.id && !isStaff(req.user)) {
      return res.status(403).json({ message: "Only the person who asked, or a teacher, can mark the answer." });
    }
    if (replyId) {
      const [reply] = await db
        .select({ id: forumReplies.id })
        .from(forumReplies)
        .where(and(eq(forumReplies.id, replyId), eq(forumReplies.threadId, thread.id)));
      if (!reply) return res.status(404).json({ message: "This reply is no longer here." });
    }
    await db.update(forumThreads).set({ answerId: replyId }).where(eq(forumThreads.id, thread.id));
    res.json({ ok: true });
  }));

  app.delete("/api/forum/:id", requireUser, wrap(async (req, res) => {
    const thread = await openThread(req);
    if (!thread) return missing(res);
    if (thread.userId !== req.user!.id && !isStaff(req.user)) return res.status(403).json({ message: "You can only delete your own question." });
    await db.transaction(async (tx) => {
      await tx.delete(forumReplies).where(eq(forumReplies.threadId, thread.id));
      await tx.delete(forumThreads).where(eq(forumThreads.id, thread.id));
    });
    res.json({ ok: true });
  }));

  app.delete("/api/forum/:id/replies/:replyId", requireUser, wrap(async (req, res) => {
    const thread = await openThread(req);
    if (!thread) return missing(res);
    const replyId = Number(req.params.replyId) || 0;
    const [gone] = await db
      .delete(forumReplies)
      .where(
        and(
          eq(forumReplies.id, replyId),
          eq(forumReplies.threadId, thread.id),
          isStaff(req.user) ? undefined : eq(forumReplies.userId, req.user!.id),
        ),
      )
      .returning({ id: forumReplies.id });
    if (!gone) return res.status(403).json({ message: "You can only delete your own reply." });
    await db.update(forumThreads).set({ answerId: null }).where(and(eq(forumThreads.id, thread.id), eq(forumThreads.answerId, replyId)));
    res.json({ ok: true });
  }));
}
