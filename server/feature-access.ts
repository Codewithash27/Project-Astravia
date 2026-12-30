/**
 * Which extras (see shared/plans.ts) a student has in a course.
 *
 *   - Assigned directly by an admin → everything
 *   - Batch                         → what the batch includes (batches.features)
 *   - Paid order                    → what the package included when it was ordered (orders.access_features)
 *   - Paid plan (Flow, Elite)       → its features, in every course the student has, while the plan runs
 *
 * In each saved list, null = everything. A student with several routes gets all of them added together,
 * so buying an upgrade only ever adds.
 */
import type { Express } from "express";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { activeGrant } from "./module-access";
import { accessGrants, batches, enrollments, orders, users } from "@shared/schema";
import { courseFeatures, featureInfo, openFeatures, planFor, planOf, toSaved, type CourseFeature, type PlanId } from "@shared/plans";

type Person = { id: number; role: string };

const isStaff = (user: Person) => user.role === "admin" || user.role === "superadmin";

/** Paid plans, running or not. Refunded ones are left out. */
const boughtBy = (who: SQL) =>
  db
    .select({ userId: orders.userId, features: orders.accessFeatures, until: orders.accessExpiresAt })
    .from(orders)
    .where(and(who, eq(orders.kind, "plan"), eq(orders.status, "paid")));
export const plansBought = (userId: number) => boughtBy(eq(orders.userId, userId));

export const stillRuns = (until: Date | null) => !until || until > new Date();

/**
 * Course id → the extras this student has there. Only courses with active access are listed,
 * unless `ended` is set: a certificate earned in time is still theirs after the access runs out.
 */
export async function featuresByCourse(userId: number, { ended = false } = {}) {
  const all = await loadFeatures(eq(accessGrants.userId, userId), eq(orders.userId, userId), ended);
  return all.get(userId) ?? new Map<number, Set<CourseFeature>>();
}

/** The plan each student is on now, and when it ends if they bought it. A student without a course is on none. */
export async function studentPlans(tenantId: number) {
  const students = db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.role, "student")));
  const ordersOf = inArray(orders.userId, students);
  const [all, bought] = await Promise.all([loadFeatures(inArray(accessGrants.userId, students), ordersOf, false), boughtBy(ordersOf)]);
  const out = new Map<number, { id: PlanId; until: Date | null }>();
  all.forEach((have, userId) => {
    const plan = planOf(Array.from(have.values()));
    if (!plan) return;
    const order = bought.find((b) => b.userId === userId && stillRuns(b.until) && planFor(b.features)?.id === plan.id);
    out.set(userId, { id: plan.id, until: order?.until ?? null });
  });
  return out;
}

export async function planCounts(tenantId: number) {
  const out: Record<PlanId, number> = { basic: 0, plus: 0, premium: 0 };
  (await studentPlans(tenantId)).forEach((plan) => out[plan.id]++);
  return out;
}

/** Student id → course id → extras. The two conditions pick the same students in both tables. */
async function loadFeatures(grantsOf: SQL, ordersOf: SQL, ended: boolean) {
  const bought = await boughtBy(ordersOf);
  const rows = await db
    .select({
      userId: accessGrants.userId,
      courseId: accessGrants.courseId,
      source: accessGrants.source,
      batch: batches.features,
      order: orders.accessFeatures,
      completedAt: enrollments.completedAt,
    })
    .from(accessGrants)
    .leftJoin(batches, and(eq(accessGrants.source, "batch"), eq(batches.id, accessGrants.sourceId)))
    .leftJoin(orders, and(eq(accessGrants.source, "package"), eq(orders.id, accessGrants.sourceId)))
    .leftJoin(enrollments, and(eq(enrollments.userId, accessGrants.userId), eq(enrollments.courseId, accessGrants.courseId)))
    .where(and(grantsOf, ended ? undefined : activeGrant));

  const all = new Map<number, Map<number, Set<CourseFeature>>>();
  for (const r of rows) {
    const open = openFeatures(r.source === "batch" ? r.batch : r.source === "package" ? r.order : null);
    const mine = all.get(r.userId) ?? new Map<number, Set<CourseFeature>>();
    const set = mine.get(r.courseId) ?? new Set<CourseFeature>();
    open.forEach((f) => set.add(f));
    for (const plan of bought) {
      if (plan.userId !== r.userId) continue;
      const inTime = ended && r.completedAt && plan.until && r.completedAt <= plan.until;
      if (stillRuns(plan.until) || inTime) openFeatures(plan.features).forEach((f) => set.add(f));
    }
    mine.set(r.courseId, set);
    all.set(r.userId, mine);
  }
  return all;
}

/** Test for one extra: `const has = await featureGate(user, "exams"); has(courseId)`. Admins have everything. */
export async function featureGate(user: Person, feature: CourseFeature) {
  if (isStaff(user)) return () => true;
  const mine = await featuresByCourse(user.id, { ended: feature === "certificate" });
  return (courseId: number) => mine.get(courseId)?.has(feature) ?? false;
}

export const notInPlan = (feature: CourseFeature) =>
  `${featureInfo[feature].label} ${feature === "exams" ? "aren't" : "isn't"} part of your plan for this course. Ask your institute about upgrading.`;

const body = z.object({ features: z.array(z.enum(courseFeatures)) });

export function registerFeatureRoutes(app: Express) {
  /** The signed-in student's extras per course, so pages can explain what a plan leaves out. */
  app.get("/api/student/features", async (req, res, next) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    try {
      const mine = await featuresByCourse(req.user!.id);
      res.json(Object.fromEntries(Array.from(mine, ([courseId, set]) => [courseId, Array.from(set)])));
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/admin/batches/:id/features", async (req, res) => {
    if (!req.isAuthenticated() || !isStaff(req.user!)) {
      return res.status(403).json({ message: "Only admins can change what a batch includes." });
    }
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Pick from the listed features." });
    try {
      const features = toSaved(parsed.data.features);
      const [saved] = await db
        .update(batches)
        .set({ features })
        .where(and(eq(batches.id, Number(req.params.id) || 0), eq(batches.tenantId, req.user!.tenantId)))
        .returning({ id: batches.id });
      if (!saved) return res.status(404).json({ message: "Batch not found" });
      res.json({ features });
    } catch (error) {
      console.error("[feature-access]", error);
      res.status(500).json({ message: "Could not save what this batch includes. Please try again." });
    }
  });
}
