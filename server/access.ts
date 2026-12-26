/**
 * Course access, by source.
 *
 * A student can get the same course four ways (Students page, Courses page, a batch, a paid package).
 * Each way writes its own row in access_grants; the enrollments row (progress, expiry) is then derived:
 *   - no grants left          → enrollment removed (lesson progress is kept in lesson_progress)
 *   - any grant without limit → enrollment open with no expiry
 *   - otherwise               → enrollment expires at the latest grant expiry (may already be past)
 * So removing one source never takes away a course another source still gives.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import { activeGrant, recountIfRestricted } from "./module-access";
import { accessGrants, enrollments, moduleOverrides, type AccessGrantSource } from "@shared/schema";

type Exec = Pick<typeof db, "select" | "insert" | "update" | "delete">;
type Pair = { userId: number; courseId: number };

const uniquePairs = (pairs: Pair[]) => {
  const seen = new Map<string, Pair>();
  for (const p of pairs) seen.set(`${p.userId}:${p.courseId}`, { userId: p.userId, courseId: p.courseId });
  return Array.from(seen.values());
};

/** Brings one enrollment in line with its grants. */
export async function syncEnrollment(exec: Exec, userId: number, courseId: number) {
  const grants = await exec
    .select({ expiresAt: accessGrants.expiresAt })
    .from(accessGrants)
    .where(and(eq(accessGrants.userId, userId), eq(accessGrants.courseId, courseId)));

  if (grants.length === 0) {
    await exec.delete(enrollments).where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));
    await exec
      .delete(moduleOverrides)
      .where(and(eq(moduleOverrides.userId, userId), eq(moduleOverrides.courseId, courseId)));
    return;
  }

  const lifetime = grants.some((g) => g.expiresAt === null);
  const accessExpiresAt = lifetime
    ? null
    : new Date(Math.max(...grants.map((g) => new Date(g.expiresAt!).getTime())));

  await exec
    .insert(enrollments)
    .values({ userId, courseId, accessExpiresAt, enrolledAt: new Date(), progress: 0 })
    .onConflictDoUpdate({
      target: [enrollments.userId, enrollments.courseId],
      set: { accessExpiresAt },
    });
  await recountIfRestricted(userId, courseId, exec);
}

async function syncAll(exec: Exec, pairs: Pair[]) {
  for (const p of uniquePairs(pairs)) await syncEnrollment(exec, p.userId, p.courseId);
}

/** Adds (or refreshes) a grant for each user × course, then updates their enrollments. */
export async function grantAccess(
  exec: Exec,
  opts: {
    userIds: number[];
    courseIds: number[];
    source: AccessGrantSource;
    sourceId?: number;
    expiresAt?: Date | null;
    grantedBy?: number | null;
  },
) {
  const rows = uniquePairs(opts.userIds.flatMap((userId) => opts.courseIds.map((courseId) => ({ userId, courseId })))).map(
    (p) => ({
      ...p,
      source: opts.source,
      sourceId: opts.sourceId ?? 0,
      expiresAt: opts.expiresAt ?? null,
      grantedBy: opts.grantedBy ?? null,
    }),
  );
  if (rows.length === 0) return;
  await exec
    .insert(accessGrants)
    .values(rows)
    .onConflictDoUpdate({
      target: [accessGrants.userId, accessGrants.courseId, accessGrants.source, accessGrants.sourceId],
      set: { expiresAt: sql`excluded.expires_at` },
    });
  await syncAll(exec, rows);
}

/** Removes grants from one source (optionally only some users / courses), then updates enrollments. */
export async function revokeAccess(
  exec: Exec,
  opts: { source: AccessGrantSource; sourceId?: number; userIds?: number[]; courseIds?: number[] },
) {
  if (opts.userIds && opts.userIds.length === 0) return;
  if (opts.courseIds && opts.courseIds.length === 0) return;
  const removed = await exec
    .delete(accessGrants)
    .where(
      and(
        eq(accessGrants.source, opts.source),
        opts.sourceId !== undefined ? eq(accessGrants.sourceId, opts.sourceId) : undefined,
        opts.userIds ? inArray(accessGrants.userId, opts.userIds) : undefined,
        opts.courseIds ? inArray(accessGrants.courseId, opts.courseIds) : undefined,
      ),
    )
    .returning({ userId: accessGrants.userId, courseId: accessGrants.courseId });
  await syncAll(exec, removed);
}

/** Ends a paid order's grants now (refund). The rows stay, so the enrollment and its progress are kept, expired. */
export async function expireOrderAccess(exec: Exec, orderId: number) {
  const ended = await exec
    .update(accessGrants)
    .set({ expiresAt: new Date() })
    .where(and(eq(accessGrants.source, "package"), eq(accessGrants.sourceId, orderId)))
    .returning({ userId: accessGrants.userId, courseId: accessGrants.courseId });
  await syncAll(exec, ended);
}

/**
 * Active grants that an admin can't remove from the Students / Courses dialogs (batch and paid ones),
 * as { id → ["batch" | "package"] } keyed by course id (for a user) or user id (for a course).
 */
export async function lockedSources(by: { userId: number } | { courseId: number }) {
  const rows = await db
    .select({ userId: accessGrants.userId, courseId: accessGrants.courseId, source: accessGrants.source })
    .from(accessGrants)
    .where(
      and(
        "userId" in by ? eq(accessGrants.userId, by.userId) : eq(accessGrants.courseId, by.courseId),
        inArray(accessGrants.source, ["batch", "package"]),
        activeGrant,
      ),
    );
  const out: Record<number, AccessGrantSource[]> = {};
  for (const r of rows) {
    const key = "userId" in by ? r.courseId : r.userId;
    const list = (out[key] ||= []);
    if (!list.includes(r.source)) list.push(r.source);
  }
  return out;
}

/** True when the user has an active manual grant for the course. */
export async function hasActiveManualGrant(userId: number, courseId: number) {
  const [row] = await db
    .select({ id: accessGrants.id })
    .from(accessGrants)
    .where(and(eq(accessGrants.userId, userId), eq(accessGrants.courseId, courseId), eq(accessGrants.source, "manual"), activeGrant))
    .limit(1);
  return !!row;
}
