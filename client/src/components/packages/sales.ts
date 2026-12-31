import { openFeatures, planLabel, plans, type PlanId, type SavedFeatures } from "@shared/plans";

/*
 * What the admin sells and who paid, for /admin/packages. API: server/payments.ts (/api/admin/packages, /plans, /orders).
 * A package sells one or more courses for one price; a plan (Flow, Elite) adds features to every course a student has.
 */

export type Course = { id: number; title: string; description?: string | null; thumbnail: string | null };

export type AdminPackage = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  originalPrice: number | null;
  accessDays: number | null;
  videoHours: number | null;
  courseDurationDays: number | null;
  features: string[];
  accessFeatures: SavedFeatures;
  isActive: boolean;
  publishStart: string | null;
  publishEnd: string | null;
  sortOrder: number;
  onSale: boolean;
  courseIds: number[];
  paidOrders: number;
  revenue: number;
};

export type PlanRow = {
  id: PlanId;
  questions: number;
  packageId: number | null;
  slug: string | null;
  isActive: boolean;
  price: number | null;
  originalPrice: number | null;
  accessDays: number | null;
  paidOrders: number;
  revenue: number;
};
export type PlanSettings = { plans: PlanRow[]; comboPercent: number };

export type Payment = {
  id: number;
  status: "created" | "paid" | "failed" | "refunded";
  packageId: number;
  packageName: string;
  amount: number;
  paymentMethod: string | null;
  razorpayPaymentId: string | null;
  failureReason: string | null;
  accessExpiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  buyerId: number;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  photo: string | null;
};

export type SaleState = "on" | "always" | "soon" | "over" | "off";
/** One row of the list: a package or a plan. */
export type Item = {
  id: number;
  name: string;
  kind: string;
  state: SaleState;
  price: number | null;
  originalPrice: number | null;
  accessDays: number | null;
  sold: number;
  earned: number;
  buyers: Payment[];
} & ({ pkg: AdminPackage; courses: Course[]; plan?: undefined } | { plan: PlanRow; pkg?: undefined; courses?: undefined });

const packageState = (p: AdminPackage): SaleState => {
  if (!p.isActive) return "off";
  if (p.onSale) return "on";
  return p.publishStart && +new Date(p.publishStart) > Date.now() ? "soon" : "over";
};

/** Everything that is for sale: the courses, best earner first, then the plans from the basic one up. */
export function saleItems(packages: AdminPackage[], settings: PlanSettings, payments: Payment[], courses: Course[]): Item[] {
  const buyers = (id: number | null) => payments.filter((o) => o.status === "paid" && o.packageId === id);
  return [
    ...packages.map((p): Item => {
      const extra = openFeatures(p.accessFeatures).length ? ` with ${planLabel(p.accessFeatures)}` : "";
      return {
        id: p.id, name: p.name, kind: (p.courseIds.length > 1 ? `${p.courseIds.length} courses` : "Course") + extra, state: packageState(p),
        price: p.price, originalPrice: p.originalPrice, accessDays: p.accessDays, sold: p.paidOrders, earned: p.revenue, buyers: buyers(p.id),
        pkg: p, courses: p.courseIds.flatMap((id) => courses.find((c) => c.id === id) ?? []),
      };
    }).sort((a, b) => b.earned - a.earned || (b.price ?? 0) - (a.price ?? 0)),
    // A plan that was never priced has no package yet, so it gets an id no package has.
    ...settings.plans.map((p, i): Item => ({
      id: p.packageId ?? -1 - i, name: plans.find((x) => x.id === p.id)!.label, kind: p.id === "basic" ? "Basic plan" : "Plan", state: p.id === "basic" ? "always" : p.isActive ? "on" : "off",
      price: p.price, originalPrice: p.originalPrice, accessDays: p.accessDays, sold: p.paidOrders, earned: p.revenue, buyers: buyers(p.packageId), plan: p,
    })),
  ];
}

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const fullDay = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
/** The year only when it is not this one. */
export const shortDay = (d: string) =>
  new Date(d).getFullYear() === new Date().getFullYear() ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : fullDay(d);
export const daysText = (days: number | null) => (days ? `${days} ${days === 1 ? "day" : "days"}` : "Lifetime");
/** When it was paid, else when it was tried. */
export const paidOn = (o: Payment) => o.paidAt ?? o.createdAt;
export const monthOf = (o: Payment) => {
  const d = new Date(paidOn(o));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
export const monthName = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: y === new Date().getFullYear() ? undefined : "numeric" });
};
