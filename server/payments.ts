/**
 * Package checkout with Razorpay.
 *
 * Flow: student opens /checkout/:slug → signs up or logs in → POST /api/checkout/orders
 * (server creates a Razorpay order at the package's DB price) → Razorpay Checkout pop-up →
 * POST /api/checkout/orders/verify (signature + payment checked server-side) → order paid,
 * courses unlocked → success page with the WhatsApp group link.
 *
 * A cart can hold several courses and one plan. It is one Razorpay payment and one order row per package.
 *
 * Keys come from .env (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET). Never trust prices or
 * "success" from the browser.
 *
 * Demo mode (no real money): used when PAYMENTS_MODE=demo, or when no Razorpay keys are set
 * outside production. "Pay" then confirms a fake payment on the server and unlocks the courses,
 * so the whole flow can be shown without a payment account.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { z } from "zod";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "./db";
import { hashPassword } from "./auth";
import { storage } from "./storage";
import { expireOrderAccess, grantAccess } from "./access";
import { assistantLimits } from "./assistant-limit";
import { featuresByCourse, plansBought, stillRuns } from "./feature-access";
import { courseFeatures, openFeatures, planFor, planOf, plans, toSaved, type CourseFeature, type PlanId } from "@shared/plans";
import { accessGrants, courses, enrollments, lessons, modules, orders, packageCourses, packages, tenants, users, type Order, type Package } from "@shared/schema";

const RZP_API = "https://api.razorpay.com/v1";
const CHECKOUT_TENANT_ID = Number(process.env.CHECKOUT_TENANT_ID || 1);

function paymentMode(): "razorpay" | "demo" | "off" {
  if (process.env.PAYMENTS_MODE === "demo") return "demo";
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) return "razorpay";
  return process.env.NODE_ENV === "production" ? "off" : "demo";
}

function razorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new HttpError(503, "Payments are not set up yet. Please try again later.");
  return { keyId, keySecret };
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function razorpay<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const { keyId, keySecret } = razorpayKeys();
  const res = await fetch(`${RZP_API}${path}`, {
    method,
    headers: {
      Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    console.error(`Razorpay ${method} ${path} failed:`, res.status, json?.error?.description || json);
    throw new HttpError(502, "Could not reach the payment gateway. Please try again.");
  }
  return json as T;
}

function isOnSale(p: Package, now = new Date()) {
  return p.isActive && (!p.publishStart || p.publishStart <= now) && (!p.publishEnd || p.publishEnd > now);
}

async function getPackageBySlug(slug: string) {
  const [pkg] = await db
    .select()
    .from(packages)
    .where(and(eq(packages.tenantId, CHECKOUT_TENANT_ID), eq(packages.slug, slug)));
  return pkg;
}

async function getPackageCourses(packageId: number) {
  return db
    .select({ id: courses.id, title: courses.title })
    .from(packageCourses)
    .innerJoin(courses, eq(courses.id, packageCourses.courseId))
    .where(eq(packageCourses.packageId, packageId))
    .orderBy(asc(courses.id));
}

/** What one order unlocked. Stays right after the package's courses change, because each order has its own grants. */
async function getOrderCourses(orderId: number) {
  return db
    .select({ id: courses.id, title: courses.title })
    .from(accessGrants)
    .innerJoin(courses, eq(courses.id, accessGrants.courseId))
    .where(and(eq(accessGrants.source, "package"), eq(accessGrants.sourceId, orderId)))
    .orderBy(asc(courses.id));
}

/** With less time than this left, buying a bigger plan is a renewal: full price, full new access time. */
const UPGRADE_MIN_DAYS = 7;
const MIN_CHARGE_PAISE = 100; // Razorpay can't charge less than ₹1

/**
 * Moving up a plan: the student paid for the same course(s) on a smaller plan, so that money is taken off.
 * The access end date stays the one they already paid for; otherwise an upgrade would be a cheap renewal.
 * Returns null when this isn't an upgrade and the full price applies.
 */
async function upgradeFor(userId: number, pkg: Package, courseIds: number[]) {
  const paid = await db
    .select({ order: orders, accessDays: packages.accessDays })
    .from(orders)
    .innerJoin(packages, eq(packages.id, orders.packageId))
    .where(and(eq(orders.userId, userId), eq(orders.kind, pkg.kind), eq(orders.status, "paid"), eq(orders.tenantId, pkg.tenantId), eq(orders.currency, pkg.currency)));
  const used = new Set(paid.map((p) => p.order.creditOrderId)); // each payment counts once
  const enough = Date.now() + UPGRADE_MIN_DAYS * 86_400_000;
  const wants = openFeatures(pkg.accessFeatures);
  const same = [...courseIds].sort().join();

  let best: typeof orders.$inferSelect | null = null;
  for (const { order, accessDays } of paid) {
    const had = openFeatures(order.accessFeatures);
    const smaller = had.length < wants.length && had.every((f) => wants.includes(f));
    if (!smaller || used.has(order.id) || accessDays !== pkg.accessDays) continue;
    if (order.accessExpiresAt && order.accessExpiresAt.getTime() < enough) continue;
    if (paymentMode() !== "demo" && order.razorpayOrderId.startsWith("demo_order_")) continue; // no real money was paid
    if (best && order.amountPaise + order.creditPaise <= best.amountPaise + best.creditPaise) continue;
    if ((await getOrderCourses(order.id)).map((c) => c.id).sort().join() === same) best = order;
  }
  if (!best) return null;
  // An upgraded plan is worth what was paid for it plus what was taken off then.
  const creditPaise = Math.min(best.amountPaise + best.creditPaise, pkg.pricePaise - MIN_CHARGE_PAISE);
  if (creditPaise <= 0) return null;
  return { orderId: best.id, creditPaise, pricePaise: pkg.pricePaise - creditPaise, until: best.accessExpiresAt };
}

const publicUpgrade = (u: Awaited<ReturnType<typeof upgradeFor>>) => u && { price: u.pricePaise / 100, credit: u.creditPaise / 100, until: u.until };

/**
 * Which of a package's courses the student can already open, and whether buying it would add anything.
 * `alsoBuying` = courses in the same cart, so a plan can be bought together with a first course.
 */
async function packageOwnership(userId: number, pkg: Package, alsoBuying: number[] = []) {
  if (pkg.kind === "plan") return planOwnership(userId, pkg, alsoBuying);
  const packageId = pkg.id;
  const included = await getPackageCourses(packageId);
  const active = new Map((await storage.getEnrollmentsByUser(userId)).map((e) => [e.courseId, e.accessExpiresAt]));
  const owned = included
    .filter((c) => active.has(c.id))
    .map((c) => ({ ...c, accessExpiresAt: active.get(c.id) ?? null }));
  const [paid] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.packageId, packageId),
        eq(orders.status, "paid"),
        sql`(${orders.accessExpiresAt} is null or ${orders.accessExpiresAt} > now())`,
      ),
    )
    .limit(1);
  const ownsAll = included.length > 0 && owned.length === included.length;
  // An upgrade: they have the courses, but this package adds e.g. exams or the AI assistant.
  const have = await featuresByCourse(userId);
  const adds = openFeatures(pkg.accessFeatures).filter((f) => owned.some((c) => !have.get(c.id)?.has(f)));
  // Nothing to gain: every course is open, and either for good or through this same package.
  const blocked = ownsAll && adds.length === 0 && (!!paid || owned.every((c) => c.accessExpiresAt === null));
  const upgrade = ownsAll && adds.length > 0 ? await upgradeFor(userId, pkg, included.map((c) => c.id)) : null;
  return { owned, total: included.length, blocked, adds, upgrade, needsCourse: false };
}

/** A plan works on every course the student has, so what it adds depends on all of them. */
async function planOwnership(userId: number, pkg: Package, alsoBuying: number[]) {
  const have = await featuresByCourse(userId);
  const running = (await plansBought(userId)).filter((p) => stillRuns(p.until));
  const everywhere = new Set(running.flatMap((p) => openFeatures(p.features)));
  const mine = [...Array.from(have.values()), ...alsoBuying.filter((id) => !have.has(id)).map(() => everywhere)];
  // The question limit is one per student, so having it through any course is enough.
  const lacks = (f: CourseFeature) => (f === "ai" ? !mine.some((set) => set.has(f)) : mine.some((set) => !set.has(f)));
  const adds = openFeatures(pkg.accessFeatures).filter(lacks);
  const needsCourse = mine.length === 0;
  const blocked = !needsCourse && adds.length === 0;
  const upgrade = !needsCourse && !blocked ? await upgradeFor(userId, pkg, []) : null;
  return { owned: [], total: 0, blocked, adds, upgrade, needsCourse };
}

/** Everything on sale for this student's institute, with what each package would add to what they have. */
export async function offersFor(user: { id: number; tenantId: number }) {
  const rows = await db
    .select()
    .from(packages)
    .where(eq(packages.tenantId, user.tenantId))
    .orderBy(asc(packages.sortOrder), asc(packages.id));
  return Promise.all(
    rows
      .filter((p) => isOnSale(p))
      .map(async (p) => ({ pkg: p, courseIds: (await getPackageCourses(p.id)).map((c) => c.id), own: await packageOwnership(user.id, p) })),
  );
}

const MAX_CART = 20;
const cartSchema = z.array(z.string().min(1).max(200)).min(1, "Your cart is empty.").max(MAX_CART, `A cart can hold up to ${MAX_CART} items.`);

async function comboPercent(tenantId: number) {
  const [row] = await db.select({ percent: tenants.planComboPercent }).from(tenants).where(eq(tenants.id, tenantId));
  return row?.percent ?? 0;
}

/** Prices a cart for one student. An item that can't be bought says why in `problem`; the prices are always the server's. */
async function quoteCart(user: { id: number; tenantId: number }, slugs: string[]) {
  const wanted = Array.from(new Set(slugs));
  const found = await db.select().from(packages).where(and(eq(packages.tenantId, user.tenantId), inArray(packages.slug, wanted)));
  const lines = await Promise.all(
    wanted.map(async (slug) => {
      const pkg = found.find((p) => p.slug === slug);
      return { slug, pkg, courses: pkg ? await getPackageCourses(pkg.id) : [] };
    }),
  );
  const sold = lines.filter((l) => l.pkg && isOnSale(l.pkg));
  const percent = await comboPercent(user.tenantId);
  const alsoBuying = Array.from(new Set(sold.flatMap((l) => l.courses.map((c) => c.id))));

  const items = await Promise.all(
    lines.map(async (line, i) => {
      const { slug, pkg, courses: list } = line;
      if (!pkg || !sold.includes(line)) {
        return { slug, pkg: null, name: pkg?.name ?? "No longer sold", courses: [], own: null, pricePaise: 0, problem: "This isn't on sale any more." };
      }
      const own = await packageOwnership(user.id, pkg, alsoBuying);
      const inBundle = sold.find(
        (o, at) => o !== line && list.length > 0 && list.every((c) => o.courses.some((x) => x.id === c.id)) && (o.courses.length > list.length || sold.indexOf(line) > at),
      );
      const problem =
        pkg.kind === "plan" && lines.findIndex((l) => l.pkg?.kind === "plan") !== i
          ? "You can buy one plan at a time."
          : own.needsCourse
            ? "A plan works on your courses, so add a course first."
            : pkg.kind === "course" && own.total === 0
              ? "This has no courses yet."
              : own.blocked
                ? "You already have this."
                : inBundle
                  ? `Already part of ${inBundle.pkg!.name}.`
                  : null;
      return { slug, pkg, name: pkg.name, courses: list, own, pricePaise: own.upgrade?.pricePaise ?? pkg.pricePaise, problem };
    }),
  );
  // A plan is cheaper together with a course. An upgrade already has its own price.
  if (percent > 0 && items.some((i) => i.pkg?.kind === "course" && !i.problem)) {
    for (const i of items) {
      if (i.pkg?.kind === "plan" && !i.own?.upgrade) i.pricePaise = Math.max(MIN_CHARGE_PAISE, Math.floor((i.pricePaise * (100 - percent)) / 10_000) * 100); // whole rupees
    }
  }
  return items;
}

function publicPackage(p: Package, courseList: { id: number; title: string }[]) {
  return {
    slug: p.slug,
    name: p.name,
    kind: p.kind,
    description: p.description,
    price: p.pricePaise / 100,
    originalPrice: p.originalPricePaise ? p.originalPricePaise / 100 : null,
    currency: p.currency,
    accessDays: p.accessDays,
    videoHours: p.videoHours,
    courseDurationDays: p.courseDurationDays,
    features: p.features,
    accessFeatures: p.accessFeatures,
    courses: courseList.map((c) => c.title),
    onSale: isOnSale(p),
  };
}

function requireUser(req: Request) {
  if (!req.isAuthenticated() || !req.user) throw new HttpError(401, "Please log in to continue.");
  return req.user;
}

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch((err) => {
      if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
      if (err instanceof z.ZodError) return res.status(400).json({ message: err.errors[0]?.message || "Invalid input" });
      next(err);
    });

const signupSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name").max(60),
  lastName: z.string().trim().min(1, "Enter your last name").max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  mobileNumber: z
    .string()
    .trim()
    .regex(/^(\+?91)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

function requireAdmin(req: Request) {
  const user = requireUser(req);
  if (user.role !== "admin" && user.role !== "superadmin") throw new HttpError(403, "Admin access required.");
  return user;
}

const optionalDate = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid date" });
      return z.NEVER;
    }
    return d;
  });

/** Admin form input. Prices are in rupees here and stored in paise. */
const DESCRIPTION_MAX_WORDS = 250;
const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

const adminPackageSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(120),
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Link name: lowercase letters, numbers and dashes only").refine((s) => s !== "cart", "Pick another link name"),
    description: z
      .string()
      .trim()
      .max(3000)
      .refine((d) => wordCount(d) <= DESCRIPTION_MAX_WORDS, `Description can be at most ${DESCRIPTION_MAX_WORDS} words`)
      .nullable()
      .optional(),
    price: z.number({ required_error: "Enter the price" }).positive("Price must be more than 0").max(10_000_000),
    originalPrice: z.number({ required_error: "Enter the original price" }).positive("Original price must be more than 0").max(10_000_000),
    videoHours: z.number({ required_error: "Enter the hours of videos" }).positive("Hours of videos must be more than 0").max(10_000),
    courseDurationDays: z
      .number({ required_error: "Enter the course duration" })
      .int("Course duration must be whole days")
      .positive("Course duration must be 1 day or more")
      .max(3650),
    accessDays: z.number().int().positive("Access days must be 1 or more").max(3650).nullable().optional(),
    features: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
    /** Extras the buyer gets; left out = keep what's saved. */
    accessFeatures: z.array(z.enum(courseFeatures)).optional().transform((list) => list && toSaved(list)),
    courseIds: z
      .array(z.number().int().positive(), { required_error: "Pick at least one course" })
      .min(1, "Pick at least one course")
      .max(30, "A package can have at most 30 courses")
      .transform((ids) => Array.from(new Set(ids))),
    isActive: z.boolean().default(true),
    publishStart: optionalDate,
    publishEnd: optionalDate,
    sortOrder: z.number().int().min(0).max(1000).default(0),
  })
  .refine((p) => p.originalPrice > p.price, { message: "Original price must be higher than the price", path: ["originalPrice"] })
  .refine((p) => !p.publishStart || !p.publishEnd || p.publishEnd > p.publishStart, { message: "Sale end must be after sale start", path: ["publishEnd"] });

async function savePackage(tenantId: number, body: unknown, id?: number, conn: Pick<typeof db, "select" | "transaction"> = db) {
  const data = adminPackageSchema.parse(body);
  const valid = await conn
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.tenantId, tenantId), inArray(courses.id, data.courseIds)));
  if (valid.length !== data.courseIds.length) throw new HttpError(400, "One of the courses doesn't exist any more.");

  const [clash] = await conn
    .select({ id: packages.id })
    .from(packages)
    .where(and(eq(packages.tenantId, tenantId), eq(packages.slug, data.slug), id ? ne(packages.id, id) : undefined));
  if (clash) throw new HttpError(409, `Another package already uses the link "${data.slug}".`);

  const values = {
    name: data.name,
    slug: data.slug,
    description: data.description || null,
    pricePaise: Math.round(data.price * 100),
    originalPricePaise: Math.round(data.originalPrice * 100),
    accessDays: data.accessDays ?? null,
    videoHours: data.videoHours,
    courseDurationDays: data.courseDurationDays,
    features: data.features,
    accessFeatures: data.accessFeatures === undefined && !id ? [] : data.accessFeatures,
    isActive: data.isActive,
    publishStart: data.publishStart,
    publishEnd: data.publishEnd,
    sortOrder: data.sortOrder,
    updatedAt: new Date(),
  };

  return conn.transaction(async (tx) => {
    let pkgId = id;
    if (pkgId) {
      const [row] = await tx
        .update(packages)
        .set(values)
        .where(and(eq(packages.id, pkgId), eq(packages.tenantId, tenantId), eq(packages.kind, "course")))
        .returning({ id: packages.id });
      if (!row) throw new HttpError(404, "Package not found.");
      await tx.delete(packageCourses).where(eq(packageCourses.packageId, pkgId));
    } else {
      const [row] = await tx.insert(packages).values({ ...values, tenantId }).returning({ id: packages.id });
      pkgId = row.id;
    }
    await tx.insert(packageCourses).values(data.courseIds.map((courseId) => ({ packageId: pkgId!, courseId })));
    return pkgId;
  });
}

const planSettingsSchema = z.object({
  comboPercent: z.number({ invalid_type_error: "Enter the discount" }).int("The discount must be a whole number").min(0).max(90, "The discount can be at most 90%"),
  plans: z.array(
  z
    .object({
      id: z.enum(["basic", "plus", "premium"]),
      questions: z.number({ invalid_type_error: "Enter the questions a day" }).int("Questions must be a whole number").min(0).max(1000, "Questions can be at most 1000 a day"),
      isActive: z.boolean(),
      price: z.number().positive("Price must be more than 0").max(10_000_000).nullable(),
      originalPrice: z.number().positive("Original price must be more than 0").max(10_000_000).nullable(),
      accessDays: z.number().int().positive("Access days must be 1 or more").max(3650).nullable(),
    })
    .refine((p) => p.id === "basic" || !p.isActive || p.price !== null, "Enter a price for each plan on sale")
    .refine((p) => !p.price || !p.originalPrice || p.originalPrice > p.price, "Original price must be higher than the price"),
  ),
});

/** Paid orders and what they brought in, for each package and plan. */
const salesByPackage = (tenantId: number) =>
  db
    .select({
      packageId: orders.packageId,
      count: sql<number>`cast(count(*) as int)`,
      revenue: sql<number>`cast(coalesce(sum(${orders.amountPaise}), 0) as int)`,
    })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), eq(orders.status, "paid")))
    .groupBy(orders.packageId);

/** The plans on the admin's sales page. Spark comes with every course; Flow and Elite are each one package of kind "plan". */
async function planSettings(tenantId: number) {
  const [sales, limits, rows] = await Promise.all([
    salesByPackage(tenantId),
    assistantLimits(tenantId),
    db.select().from(packages).where(and(eq(packages.tenantId, tenantId), eq(packages.kind, "plan"))).orderBy(asc(packages.id)),
  ]);
  const list = plans.map((p) => {
    const sold = rows.find((r) => planFor(r.accessFeatures)?.id === p.id);
    const sale = sales.find((x) => x.packageId === sold?.id);
    return {
      id: p.id as PlanId,
      questions: limits[p.id],
      packageId: sold?.id ?? null,
      slug: sold?.slug ?? null,
      isActive: sold?.isActive ?? false,
      price: sold ? sold.pricePaise / 100 : null,
      originalPrice: sold?.originalPricePaise ? sold.originalPricePaise / 100 : null,
      accessDays: sold ? sold.accessDays : 180,
      paidOrders: sale?.count ?? 0,
      revenue: (sale?.revenue ?? 0) / 100,
    };
  });
  return { plans: list, comboPercent: await comboPercent(tenantId) };
}

async function savePlanSettings(tenantId: number, body: unknown) {
  const { plans: rows, comboPercent: planComboPercent } = planSettingsSchema.parse(body);
  const { plans: now } = await planSettings(tenantId);
  await db.transaction(async (tx) => {
    const limits = Object.fromEntries(now.map((p) => [p.id, rows.find((r) => r.id === p.id)?.questions ?? p.questions])) as Record<PlanId, number>;
    await tx.update(tenants).set({ assistantLimits: limits, planComboPercent }).where(eq(tenants.id, tenantId));
    for (const row of rows) {
      const plan = plans.find((p) => p.id === row.id)!;
      const saved = now.find((p) => p.id === row.id)!;
      if (row.id === "basic") continue;
      if (row.price === null) {
        if (saved.packageId) await tx.update(packages).set({ isActive: false, updatedAt: new Date() }).where(eq(packages.id, saved.packageId));
        continue;
      }
      const values = {
        pricePaise: Math.round(row.price * 100),
        originalPricePaise: row.originalPrice ? Math.round(row.originalPrice * 100) : null,
        accessDays: row.accessDays,
        isActive: row.isActive,
        updatedAt: new Date(),
      };
      if (saved.packageId) {
        await tx.update(packages).set(values).where(eq(packages.id, saved.packageId));
        continue;
      }
      const slug = `${plan.label.toLowerCase()}-plan`;
      const [clash] = await tx.select({ id: packages.id }).from(packages).where(and(eq(packages.tenantId, tenantId), eq(packages.slug, slug)));
      if (clash) throw new HttpError(409, `A package already uses the link "${slug}". Change its link first.`);
      await tx.insert(packages).values({ ...values, tenantId, kind: "plan", name: `${plan.label} plan`, slug, accessFeatures: toSaved(plan.features) });
    }
  });
}

const verifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

type RzpOrder = { id: string; amount: number; currency: string; status: string };
type RzpPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  amount_refunded?: number;
  refund_status?: string | null;
  error_description?: string | null;
};

/**
 * Takes access away after a full refund. A course stays open only if another source still covers it;
 * progress is kept (the enrollment is expired, not deleted), so buying again restores everything.
 */
async function refundOrder(razorpayOrderId: string) {
  return db.transaction(async (tx) => {
    const done = await tx
      .update(orders)
      .set({ status: "refunded", updatedAt: new Date() })
      .where(and(eq(orders.razorpayOrderId, razorpayOrderId), eq(orders.status, "paid")))
      .returning({ id: orders.id });
    if (!done.length) return false; // already refunded, or never paid

    // This order's grants end now; a course stays open only if another source (another order, a batch,
    // an admin) still covers it. Progress is kept, so buying again restores everything.
    // A refunded plan needs nothing here: only paid ones count (see feature-access.ts).
    for (const { id } of done) await expireOrderAccess(tx, id);
    return true;
  });
}

const totalOf = (rows: Order[]) => rows.reduce((sum, o) => sum + o.amountPaise, 0);
const paidInFull = (payment: RzpPayment, rows: Order[]) => payment.amount === totalOf(rows) && payment.currency === rows[0].currency;

/** Handles one signed Razorpay webhook event. Every branch is safe to repeat: Razorpay retries until it gets a 2xx. */
async function handleWebhookEvent(event: string, payload: any): Promise<string> {
  const payment: RzpPayment | undefined = payload?.payment?.entity;
  if (!payment?.order_id) return "ignored: no payment";
  const rows = await db.select().from(orders).where(eq(orders.razorpayOrderId, payment.order_id));
  const [order] = rows;
  if (!order) return "ignored: order not from this LMS";
  if (!paidInFull(payment, rows)) {
    console.error(`Razorpay webhook ${event}: amount mismatch on order ${order.id}`);
    return "ignored: amount mismatch";
  }

  switch (event) {
    case "payment.authorized": {
      // Only reached when the buyer left before /verify ran and auto-capture is off.
      if (order.status === "paid") return "already paid";
      let p = payment;
      try {
        p = await razorpay<RzpPayment>("POST", `/payments/${encodeURIComponent(payment.id)}/capture`, { amount: totalOf(rows), currency: order.currency });
      } catch {
        p = await razorpay<RzpPayment>("GET", `/payments/${encodeURIComponent(payment.id)}`); // may already be captured
      }
      if (p.status !== "captured") return `not captured (${p.status})`;
      return (await fulfilOrders(order.razorpayOrderId, p)) ? "paid" : "already paid";
    }
    case "payment.captured":
    case "order.paid":
      return (await fulfilOrders(order.razorpayOrderId, payment)) ? "paid" : "already paid";
    case "payment.failed":
      await db
        .update(orders)
        .set({ status: "failed", failureReason: payment.error_description || "Payment failed", updatedAt: new Date() })
        .where(and(eq(orders.razorpayOrderId, order.razorpayOrderId), inArray(orders.status, ["created", "failed"])));
      return "failed";
    case "refund.processed": {
      const fullyRefunded = payment.refund_status === "full" || (payment.amount_refunded ?? 0) >= payment.amount;
      if (!fullyRefunded) return "partial refund: access kept";
      return (await refundOrder(order.razorpayOrderId)) ? "refunded" : "already refunded";
    }
    default:
      return "ignored: event not used";
  }
}

/** Marks everything in one payment as paid and unlocks it. Safe to call twice: only the first call does the work. */
async function fulfilOrders(razorpayOrderId: string, payment: RzpPayment) {
  return db.transaction(async (tx) => {
    const bought = await tx
      .update(orders)
      .set({ status: "paid", razorpayPaymentId: payment.id, paymentMethod: payment.method ?? null, failureReason: null, paidAt: new Date(), updatedAt: new Date() })
      .where(and(eq(orders.razorpayOrderId, razorpayOrderId), inArray(orders.status, ["created", "failed"])))
      .returning();
    if (!bought.length) return false; // already fulfilled, or refunded since
    for (const order of bought) await unlock(tx, order);
    return true;
  });
}

async function unlock(tx: Pick<typeof db, "select" | "insert" | "update" | "delete">, order: Order) {
    const [pkg] = await tx.select().from(packages).where(eq(packages.id, order.packageId));
    let expiresAt = pkg?.accessDays ? new Date(Date.now() + pkg.accessDays * 86_400_000) : null;
    if (order.creditOrderId) {
      // An upgrade keeps the end date of the plan it replaces, as long as that plan is still running.
      const [from] = await tx.select().from(orders).where(eq(orders.id, order.creditOrderId));
      if (from?.status === "paid" && (!from.accessExpiresAt || from.accessExpiresAt > new Date())) expiresAt = from.accessExpiresAt;
    }
    if (expiresAt) {
      await tx.update(orders).set({ accessExpiresAt: expiresAt }).where(eq(orders.id, order.id));
    }
    const links = await tx.select({ courseId: packageCourses.courseId }).from(packageCourses).where(eq(packageCourses.packageId, order.packageId));
    // One grant per course for this order; existing progress is kept and lifetime access from
    // anywhere else stays lifetime (see server/access.ts).
    await grantAccess(tx, {
      userIds: [order.userId],
      courseIds: links.map((l) => l.courseId),
      source: "package",
      sourceId: order.id,
      expiresAt,
    });
}

/**
 * Lets the landing page (another domain, e.g. on Hostinger) read the public package list for its pop-up.
 * Only origins listed in CHECKOUT_ALLOWED_ORIGINS, only these read-only routes, and never with cookies.
 */
const allowedOrigins = new Set(
  (process.env.CHECKOUT_ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean),
);
function allowLandingPage(req: Request, res: Response, next: () => void) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET");
  }
  next();
}

export function registerPaymentRoutes(app: Express) {
  app.use("/api/checkout/packages", allowLandingPage); // also covers /:slug

  /** Public: packages for the landing page pop-up. */
  app.get(
    "/api/checkout/packages",
    wrap(async (_req, res) => {
      const rows = await db.select().from(packages).where(and(eq(packages.tenantId, CHECKOUT_TENANT_ID), eq(packages.kind, "course"))).orderBy(asc(packages.sortOrder), asc(packages.id));
      const onSale = rows.filter((p) => isOnSale(p));
      const result = await Promise.all(onSale.map(async (p) => publicPackage(p, await getPackageCourses(p.id))));
      res.json(result);
    }),
  );

  /** Public: one package for the checkout page. */
  app.get(
    "/api/checkout/packages/:slug",
    wrap(async (req, res) => {
      const pkg = await getPackageBySlug(req.params.slug);
      if (!pkg) throw new HttpError(404, "This package doesn't exist.");
      res.json({ ...publicPackage(pkg, await getPackageCourses(pkg.id)), demoPayments: paymentMode() === "demo" });
    }),
  );

  /** For the signed-in buyer: courses of this package they already have, so nobody pays twice by mistake. */
  app.get(
    "/api/checkout/owned/:slug",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const pkg = await getPackageBySlug(req.params.slug);
      if (!pkg || pkg.tenantId !== user.tenantId) throw new HttpError(404, "This package doesn't exist.");
      const own = await packageOwnership(user.id, pkg);
      res.json({ ...own, upgrade: publicUpgrade(own.upgrade) });
    }),
  );

  /** The student shop: courses (and bundles) to buy, and the plans that add features to all of them. */
  app.get(
    "/api/student/shop",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const [offers, limits, have, bought] = await Promise.all([
        offersFor(user),
        assistantLimits(user.tenantId),
        featuresByCourse(user.id),
        plansBought(user.id),
      ]);
      const ids = Array.from(new Set(offers.flatMap((o) => o.courseIds)));
      const details = ids.length
        ? await db
            .select({
              id: courses.id,
              title: courses.title,
              description: courses.description,
              difficulty: courses.difficulty,
              thumbnail: courses.thumbnail,
              moduleCount: sql<number>`count(distinct ${modules.id})::int`,
              lessonCount: sql<number>`count(distinct ${lessons.id})::int`,
            })
            .from(courses)
            .leftJoin(modules, eq(modules.courseId, courses.id))
            .leftJoin(lessons, eq(lessons.moduleId, modules.id))
            .where(inArray(courses.id, ids))
            .groupBy(courses.id)
        : [];
      const priced = ({ pkg, own }: (typeof offers)[number]) => ({
        slug: pkg.slug,
        name: pkg.name,
        price: pkg.pricePaise / 100,
        originalPrice: pkg.originalPricePaise ? pkg.originalPricePaise / 100 : null,
        accessDays: pkg.accessDays,
        blocked: own.blocked,
        upgrade: publicUpgrade(own.upgrade),
      });

      // A batch can give them the features of a plan too.
      const current = planOf(Array.from(have.values()));
      const paidPlan = bought.find((b) => stillRuns(b.until) && planFor(b.features)?.id === current?.id);

      res.json({
        courses: offers
          .filter((o) => o.pkg.kind === "course" && o.courseIds.length > 0)
          .map((o) => ({
            ...priced(o),
            courses: o.courseIds.map((id) => details.find((c) => c.id === id)!),
            ownedCount: o.own.owned.length,
            accessFeatures: o.pkg.accessFeatures,
          })),
        plans: plans.map((p) => {
          const offer = offers.find((o) => o.pkg.kind === "plan" && planFor(o.pkg.accessFeatures)?.id === p.id);
          return { id: p.id, questions: limits[p.id], offer: offer ? { ...priced(offer), adds: offer.own.adds } : null };
        }),
        current: current?.id ?? null,
        currentUntil: paidPlan?.until ?? null,
        comboPercent: await comboPercent(user.tenantId),
      });
    }),
  );

  /** Quick sign-up for buyers. Always creates a student; the email is the username. */
  app.post(
    "/api/checkout/register",
    wrap(async (req, res) => {
      if (req.isAuthenticated()) throw new HttpError(400, "You're already logged in.");
      const data = signupSchema.parse(req.body);
      if (await storage.getUserByUsername(data.email)) {
        throw new HttpError(409, "An account with this email already exists. Please log in instead.");
      }
      const user = await storage.createUser({
        username: data.email,
        password: await hashPassword(data.password),
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        mobileNumber: data.mobileNumber.replace(/^(\+?91)/, ""),
        dateOfBirth: "",
        educationLevel: "",
        schoolCollege: "",
        yearOfStudy: "",
        role: "student",
        tenantId: CHECKOUT_TENANT_ID,
      });
      const { password: _p, ...safeUser } = user;
      await new Promise<void>((resolve, reject) => req.login(user, (err) => (err ? reject(err) : resolve())));
      res.status(201).json(safeUser);
    }),
  );

  /** What a cart costs this student right now, and anything in it they can't buy. */
  app.post(
    "/api/checkout/quote",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const slugs = cartSchema.parse(req.body?.slugs);
      const items = await quoteCart(user, slugs);
      res.json({
        items: items.map(({ slug, pkg, name, courses: list, own, pricePaise, problem }) => ({
          slug,
          name,
          kind: pkg?.kind ?? "course",
          courses: list.map((c) => c.title),
          accessFeatures: pkg?.accessFeatures ?? [],
          accessDays: pkg?.accessDays ?? null,
          listPrice: (pkg?.pricePaise ?? 0) / 100,
          price: pricePaise / 100,
          upgrade: publicUpgrade(own?.upgrade ?? null),
          problem,
        })),
        comboPercent: await comboPercent(user.tenantId),
        total: items.filter((i) => !i.problem).reduce((sum, i) => sum + i.pricePaise, 0) / 100,
        demoPayments: paymentMode() === "demo",
      });
    }),
  );

  /** Creates one Razorpay order for everything in the cart, at today's prices, less what was already paid for an upgrade. */
  app.post(
    "/api/checkout/orders",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const slugs = cartSchema.parse(req.body?.slugs ?? (req.body?.slug ? [req.body.slug] : []));
      const items = await quoteCart(user, slugs);
      const wrong = items.find((i) => i.problem);
      if (wrong) throw new HttpError(409, items.length > 1 ? `${wrong.name}: ${wrong.problem}` : wrong.problem!);
      const amountPaise = items.reduce((sum, i) => sum + i.pricePaise, 0);
      const currency = items[0].pkg!.currency;
      if (items.some((i) => i.pkg!.currency !== currency)) throw new HttpError(409, "These items are priced in different currencies. Please buy them one by one.");
      const packageName = items.map((i) => i.name).join(" + ");

      const demo = paymentMode() === "demo";
      const gatewayId = demo
        ? `demo_order_${randomBytes(8).toString("hex")}`
        : (
            await razorpay<RzpOrder>("POST", "/orders", {
              amount: amountPaise,
              currency,
              receipt: `u${user.id}-${Date.now()}`,
              notes: { packages: items.map((i) => i.slug).join(", ").slice(0, 250), user_id: String(user.id) },
            })
          ).id;

      const [order] = await db
        .insert(orders)
        .values(
          items.map(({ pkg, own, pricePaise }) => ({
            tenantId: pkg!.tenantId,
            userId: user.id,
            packageId: pkg!.id,
            packageName: pkg!.name,
            kind: pkg!.kind,
            amountPaise: pricePaise,
            creditOrderId: own!.upgrade?.orderId ?? null,
            creditPaise: own!.upgrade?.creditPaise ?? 0,
            accessFeatures: pkg!.accessFeatures,
            currency,
            razorpayOrderId: gatewayId,
          })),
        )
        .returning();

      const created = { orderId: order.id, amount: amountPaise, currency, packageName };
      if (demo) return res.status(201).json({ ...created, demo: true });
      res.status(201).json({
        ...created,
        razorpayOrderId: gatewayId,
        keyId: razorpayKeys().keyId,
        // Razorpay only accepts the prefilled number with its country code.
        prefill: {
          name: `${user.firstName} ${user.lastName}`.trim(),
          email: user.email,
          contact: /^[6-9]\d{9}$/.test(user.mobileNumber ?? "") ? `+91${user.mobileNumber}` : user.mobileNumber,
        },
      });
    }),
  );

  /** Demo mode only: marks the buyer's own unpaid order as paid with a fake payment and unlocks the courses. */
  app.post(
    "/api/checkout/orders/:id/demo-pay",
    wrap(async (req, res) => {
      const user = requireUser(req);
      if (paymentMode() !== "demo") throw new HttpError(404, "Not found.");
      const id = Number(req.params.id);
      const [order] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.userId, user.id)));
      if (!order || !order.razorpayOrderId?.startsWith("demo_order_")) throw new HttpError(404, "Order not found.");
      if (order.status !== "paid") {
        await fulfilOrders(order.razorpayOrderId, {
          id: `demo_pay_${randomBytes(7).toString("hex")}`,
          order_id: order.razorpayOrderId,
          amount: order.amountPaise,
          currency: order.currency,
          method: "demo",
          status: "captured",
        } as RzpPayment);
      }
      res.json({ orderId: order.id, status: "paid" });
    }),
  );

  /** Confirms a payment: checks Razorpay's signature, then the payment itself, then unlocks the courses. */
  app.post(
    "/api/checkout/orders/verify",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const body = verifySchema.parse(req.body);
      const rows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.razorpayOrderId, body.razorpay_order_id), eq(orders.userId, user.id)));
      const [order] = rows;
      if (!order) throw new HttpError(404, "Order not found.");
      if (order.status === "paid") return res.json({ orderId: order.id, status: "paid" });

      const expected = createHmac("sha256", razorpayKeys().keySecret)
        .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`)
        .digest("hex");
      const given = Buffer.from(body.razorpay_signature);
      if (given.length !== expected.length || !timingSafeEqual(given, Buffer.from(expected))) {
        throw new HttpError(400, "We couldn't confirm this payment. If money was deducted, contact us.");
      }

      let payment = await razorpay<RzpPayment>("GET", `/payments/${encodeURIComponent(body.razorpay_payment_id)}`);
      if (payment.order_id !== order.razorpayOrderId || !paidInFull(payment, rows)) {
        throw new HttpError(400, "Payment details don't match this order. Please contact us.");
      }
      if (payment.status === "authorized") {
        payment = await razorpay<RzpPayment>("POST", `/payments/${encodeURIComponent(payment.id)}/capture`, {
          amount: totalOf(rows),
          currency: order.currency,
        });
      }
      if (payment.status !== "captured") {
        throw new HttpError(400, "Payment isn't complete yet. If money was deducted, contact us.");
      }

      await fulfilOrders(order.razorpayOrderId, payment);
      res.json({ orderId: order.id, status: "paid" });
    }),
  );

  /**
   * Razorpay → LMS server-to-server events. Covers a buyer closing the tab right after paying, and refunds
   * made in the Razorpay dashboard. Set it up in Dashboard → Settings → Webhooks with RAZORPAY_WEBHOOK_SECRET.
   */
  app.post("/api/payments/razorpay-webhook", async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ message: "Webhook not configured" });
    const raw: Buffer | undefined = (req as any).rawBody;
    const given = Buffer.from(String(req.headers["x-razorpay-signature"] || ""));
    const expected = Buffer.from(createHmac("sha256", secret).update(raw ?? "").digest("hex"));
    if (!raw || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return res.status(400).json({ message: "Invalid signature" });
    }
    try {
      const result = await handleWebhookEvent(String(req.body?.event || ""), req.body?.payload);
      console.log(`Razorpay webhook ${req.body?.event}: ${result}`);
      res.json({ ok: true, result });
    } catch (err) {
      console.error("Razorpay webhook failed:", err);
      res.status(500).json({ message: "Retry later" }); // Razorpay retries on non-2xx
    }
  });

  /** Records a failed attempt (shown to admins later). A retry on the same order can still succeed. */
  app.post(
    "/api/checkout/orders/failed",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const body = z
        .object({ razorpay_order_id: z.string().min(1), reason: z.string().max(300).optional(), razorpay_payment_id: z.string().optional() })
        .parse(req.body);
      await db
        .update(orders)
        .set({ status: "failed", failureReason: body.reason ?? "Payment failed", updatedAt: new Date() })
        .where(and(eq(orders.razorpayOrderId, body.razorpay_order_id), eq(orders.userId, user.id), inArray(orders.status, ["created", "failed"])));
      res.json({ ok: true });
    }),
  );

  // ---------------------------------------------------------------- Admin

  /** All packages of the admin's tenant, with their courses and sales figures. */
  app.get(
    "/api/admin/packages",
    wrap(async (req, res) => {
      const admin = requireAdmin(req);
      const rows = await db.select().from(packages).where(and(eq(packages.tenantId, admin.tenantId), eq(packages.kind, "course"))).orderBy(asc(packages.sortOrder), asc(packages.id));
      const links = rows.length
        ? await db.select().from(packageCourses).where(inArray(packageCourses.packageId, rows.map((p) => p.id)))
        : [];
      const sales = await salesByPackage(admin.tenantId);
      res.json(
        rows.map((p) => {
          const s = sales.find((x) => x.packageId === p.id);
          return {
            id: p.id,
            name: p.name,
            slug: p.slug,
            description: p.description,
            price: p.pricePaise / 100,
            originalPrice: p.originalPricePaise ? p.originalPricePaise / 100 : null,
            accessDays: p.accessDays,
            videoHours: p.videoHours,
            courseDurationDays: p.courseDurationDays,
            features: p.features,
            accessFeatures: p.accessFeatures,
            isActive: p.isActive,
            publishStart: p.publishStart,
            publishEnd: p.publishEnd,
            sortOrder: p.sortOrder,
            onSale: isOnSale(p),
            courseIds: links.filter((l) => l.packageId === p.id).map((l) => l.courseId),
            paidOrders: s?.count ?? 0,
            revenue: (s?.revenue ?? 0) / 100,
          };
        }),
      );
    }),
  );

  app.post(
    "/api/admin/packages",
    wrap(async (req, res) => {
      const admin = requireAdmin(req);
      res.status(201).json({ id: await savePackage(admin.tenantId, req.body) });
    }),
  );

  /** What each plan costs and how many assistant questions a day it gives. */
  app.get("/api/admin/plans", wrap(async (req, res) => res.json(await planSettings(requireAdmin(req).tenantId))));
  app.put(
    "/api/admin/plans",
    wrap(async (req, res) => {
      const admin = requireAdmin(req);
      await savePlanSettings(admin.tenantId, req.body);
      res.json(await planSettings(admin.tenantId));
    }),
  );

  app.put(
    "/api/admin/packages/:id",
    wrap(async (req, res) => {
      const admin = requireAdmin(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw new HttpError(400, "Invalid package.");
      res.json({ id: await savePackage(admin.tenantId, req.body, id) });
    }),
  );

  /** Orders of the admin's tenant, newest first, with the buyer's name and contact. */
  app.get(
    "/api/admin/orders",
    wrap(async (req, res) => {
      const admin = requireAdmin(req);
      const rows = await db
        .select({
          id: orders.id,
          status: orders.status,
          packageId: orders.packageId,
          packageName: orders.packageName,
          amountPaise: orders.amountPaise,
          paymentMethod: orders.paymentMethod,
          razorpayPaymentId: orders.razorpayPaymentId,
          failureReason: orders.failureReason,
          accessExpiresAt: orders.accessExpiresAt,
          paidAt: orders.paidAt,
          createdAt: orders.createdAt,
          buyerId: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          mobileNumber: users.mobileNumber,
          photo: users.profilePhoto,
        })
        .from(orders)
        .innerJoin(users, eq(users.id, orders.userId))
        .where(eq(orders.tenantId, admin.tenantId))
        .orderBy(desc(orders.createdAt))
        .limit(1000);
      res.json(rows.map(({ amountPaise, ...o }) => ({ ...o, amount: amountPaise / 100 })));
    }),
  );

  /**
   * The student's time-limited courses: when access ends, whether it already ended, and which package
   * renews it (the one they bought, if still on sale, else any package on sale with that course).
   * Courses with lifetime access are left out: there is nothing to show or renew.
   */
  app.get(
    "/api/checkout/my-access",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const rows = await db
        .select({
          courseId: enrollments.courseId,
          courseTitle: courses.title,
          accessExpiresAt: enrollments.accessExpiresAt,
          expired: sql<boolean>`${enrollments.accessExpiresAt} <= now()`,
        })
        .from(enrollments)
        .innerJoin(courses, eq(courses.id, enrollments.courseId))
        .where(and(eq(enrollments.userId, user.id), sql`${enrollments.accessExpiresAt} is not null`));
      if (!rows.length) return res.json([]);

      const courseIds = rows.map((r) => r.courseId);
      const offers = await db
        .select({ pkg: packages, courseId: packageCourses.courseId })
        .from(packageCourses)
        .innerJoin(packages, eq(packages.id, packageCourses.packageId))
        .where(and(eq(packages.tenantId, user.tenantId), inArray(packageCourses.courseId, courseIds)))
        .orderBy(asc(packages.pricePaise), asc(packages.id)); // cheapest first, so a bundle isn't suggested over the single course
      const bought = await db
        .select({ packageId: orders.packageId })
        .from(orders)
        .where(and(eq(orders.userId, user.id), inArray(orders.status, ["paid", "refunded"])))
        .orderBy(desc(orders.id));

      res.json(
        rows.map((r) => {
          const onSale = offers.filter((o) => o.courseId === r.courseId && isOnSale(o.pkg));
          const preferred = onSale.find((o) => bought.some((b) => b.packageId === o.pkg.id)) ?? onSale[0];
          return { ...r, renewSlug: preferred?.pkg.slug ?? null };
        }),
      );
    }),
  );

  /** Order details for the success page. The WhatsApp link is only given for paid orders. */
  app.get(
    "/api/checkout/orders/:id",
    wrap(async (req, res) => {
      const user = requireUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw new HttpError(400, "Invalid order.");
      const [order] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.userId, user.id)));
      if (!order) throw new HttpError(404, "Order not found.");
      const paid = order.status === "paid";
      const all = await db.select().from(orders).where(and(eq(orders.razorpayOrderId, order.razorpayOrderId), eq(orders.userId, user.id))).orderBy(asc(orders.id));
      const unlocked = paid ? (await Promise.all(all.map((o) => getOrderCourses(o.id)))).flat() : [];
      res.json({
        id: order.id,
        status: order.status,
        items: all.map((o) => ({ id: o.id, name: o.packageName, kind: o.kind, amount: o.amountPaise / 100, accessExpiresAt: o.accessExpiresAt })),
        amount: totalOf(all) / 100,
        currency: order.currency,
        paymentId: order.razorpayPaymentId,
        paidAt: order.paidAt,
        courses: unlocked.filter((c, i) => unlocked.findIndex((x) => x.id === c.id) === i),
        whatsappLink: paid ? process.env.WHATSAPP_GROUP_LINK || null : null,
      });
    }),
  );
}
