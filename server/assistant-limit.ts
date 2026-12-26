/**
 * How many questions a day a student may ask the AI assistant. The limit goes with their plan (the best one, if a
 * batch or course gives another) and admins set the numbers. A day starts at midnight in India.
 */
import type { NextFunction, Request, Response } from "express";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "./db";
import { featuresByCourse } from "./feature-access";
import { assistantUsage, tenants } from "@shared/schema";
import { defaultLimits, limitPlan, type AssistantLimits, type CourseFeature } from "@shared/plans";

type Student = { id: number; tenantId: number };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const mine = (userId: number, day: string) => and(eq(assistantUsage.userId, userId), eq(assistantUsage.day, day));

export async function assistantLimits(tenantId: number): Promise<AssistantLimits> {
  const [row] = await db.select({ saved: tenants.assistantLimits }).from(tenants).where(eq(tenants.id, tenantId));
  return { ...defaultLimits, ...row?.saved };
}

export async function assistantAllowance(user: Student) {
  const [limits, have, [row]] = await Promise.all([
    assistantLimits(user.tenantId),
    featuresByCourse(user.id),
    db.select().from(assistantUsage).where(mine(user.id, today())),
  ]);
  const plan = limitPlan(new Set(Array.from(have.values()).flatMap((set): CourseFeature[] => Array.from(set))));
  const limit = limits[plan];
  return { plan, limit, left: Math.max(0, limit - (row?.used ?? 0)) };
}

/**
 * Uses up one question. Returns null when none are left, else a function that gives it back if no answer came.
 * One statement does the check and the count, so questions sent at the same moment can't slip past the limit.
 */
export async function takeQuestion(user: Student) {
  const { limit } = await assistantAllowance(user);
  const day = today();
  if (limit < 1) return null;
  const [row] = await db
    .insert(assistantUsage)
    .values({ userId: user.id, day, used: 1 })
    .onConflictDoUpdate({
      target: [assistantUsage.userId, assistantUsage.day],
      set: { used: sql`${assistantUsage.used} + 1` },
      setWhere: sql`${assistantUsage.used} < ${limit}`,
    })
    .returning({ used: assistantUsage.used });
  if (!row) return null;
  return () =>
    db
      .update(assistantUsage)
      .set({ used: sql`${assistantUsage.used} - 1` })
      .where(and(mine(user.id, day), gt(assistantUsage.used, 0)));
}

export const outOfQuestions = (limit: number) =>
  `That's all ${limit} questions for today. You get ${limit} more after midnight.`;

/** The older AI routes (chat with images, picture making): Elite only, and they use up the same daily questions. */
export async function requireAnyAi(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!;
    if (user.role === "admin" || user.role === "superadmin") return next();
    const { plan, limit } = await assistantAllowance(user);
    if (plan !== "premium") return res.status(403).json({ message: "This isn't part of your plan." });
    if (!(await takeQuestion(user))) return res.status(429).json({ message: outOfQuestions(limit) });
    next();
  } catch (error) {
    next(error);
  }
}
