import { toLocalInput } from "@/lib/local-datetime";
import { useMemo, useState } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Check, Copy, ExternalLink, IndianRupee, Layers, Package as PackageIcon, Pencil, Plus, Receipt, Search, TriangleAlert,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { FactLine } from "@/components/dashboard/fact-line";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PlanPicker } from "@/components/courses/plan-picker";
import { cn } from "@/lib/utils";
import { ASSISTANT } from "@shared/brand";
import { openFeatures, planLabel, plans, type CourseFeature, type PlanId, type SavedFeatures } from "@shared/plans";

/*
 * Paid packages (Razorpay). One package sells one or more courses (a bundle) for one price, with optional time-limited access.
 * The Plans tab prices what is sold on top of courses (Flow, Elite) and sets the assistant's questions a day.
 * API: server/payments.ts (/api/admin/packages, /api/admin/plans, /api/admin/orders). Buyers pay at /checkout/<slug>.
 */

type AdminPackage = {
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

type AdminOrder = {
  id: number;
  status: "created" | "paid" | "failed" | "refunded";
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
};

type Course = { id: number; title: string; description?: string | null };

/** Course descriptions are rich text; keep plain words, capped at the package word limit. */
const plainText = (html: string | null | undefined) =>
  (html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 250).join(" ");

const DESCRIPTION_MAX_WORDS = 250;
const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const monthKey = (d: string) => {
  const t = new Date(d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
};
const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en-IN", { month: "long" }));
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
};
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const fmtDate = (d: string | null) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

const ORDER_STATUS: Record<AdminOrder["status"], { label: string; tone: string }> = {
  paid: { label: "Paid", tone: "lime" },
  created: { label: "Not completed", tone: "muted" },
  failed: { label: "Failed", tone: "rose" },
  refunded: { label: "Refunded", tone: "amber" },
};

type FormState = {
  name: string;
  slug: string;
  description: string;
  price: string;
  originalPrice: string;
  accessDays: string;
  videoHours: string;
  courseDurationDays: string;
  features: string;
  /** Features of packages from before plans were sold on their own. New packages have none. */
  included: CourseFeature[];
  /** In the order they were picked; the first one fills in the name, link and description. */
  courseIds: number[];
  isActive: boolean;
  publishStart: string;
  publishEnd: string;
  sortOrder: string;
};

const emptyForm: FormState = {
  name: "",
  slug: "",
  description: "",
  price: "",
  originalPrice: "",
  accessDays: "30",
  videoHours: "",
  courseDurationDays: "",
  features: "",
  included: [],
  courseIds: [],
  isActive: true,
  publishStart: "",
  publishEnd: "",
  sortOrder: "0",
};

const DIALOG =
  "max-h-[92vh] max-w-2xl gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden";

function Field({ label, hint, wide, children }: { label: string; hint?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn("pkg-field", wide && "wide")}>
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

function PackageDialog({
  open,
  onOpenChange,
  editing,
  courses,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: AdminPackage | null;
  courses: Course[];
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadedFor, setLoadedFor] = useState<number | "new" | null>(null);

  // Load the form each time the dialog opens for a different package.
  const key = editing ? editing.id : "new";
  if (open && loadedFor !== key) {
    setLoadedFor(key);
    setError(null);
    setSlugTouched(!!editing);
    setForm(
      editing
        ? {
            name: editing.name,
            slug: editing.slug,
            description: editing.description ?? "",
            price: String(editing.price),
            originalPrice: editing.originalPrice ? String(editing.originalPrice) : "",
            accessDays: editing.accessDays ? String(editing.accessDays) : "",
            videoHours: editing.videoHours ? String(editing.videoHours) : "",
            courseDurationDays: editing.courseDurationDays ? String(editing.courseDurationDays) : "",
            features: editing.features.join("\n"),
            included: openFeatures(editing.accessFeatures),
            courseIds: editing.courseIds,
            isActive: editing.isActive,
            publishStart: toLocalInput(editing.publishStart),
            publishEnd: toLocalInput(editing.publishEnd),
            sortOrder: String(editing.sortOrder),
          }
        : emptyForm,
    );
  }
  if (!open && loadedFor !== null) setLoadedFor(null);

  const hadFeatures = !!editing && openFeatures(editing.accessFeatures).length > 0;

  const descWords = wordCount(form.description);
  // The first picked course fills in the name, link and description. A field is replaced when it's empty or
  // still holds what the previous first course filled in, so anything typed by hand is kept. The link of a
  // saved package never changes on its own: links already shared would break.
  const toggleCourse = (id: number) => {
    setForm((f) => {
      const courseIds = f.courseIds.includes(id) ? f.courseIds.filter((x) => x !== id) : [...f.courseIds, id];
      const next = { ...f, courseIds };
      const lead = courses.find((x) => x.id === courseIds[0]);
      if (!lead || courseIds[0] === f.courseIds[0]) return next;
      const prev = courses.find((x) => x.id === f.courseIds[0]);
      const untouched = (value: string, prevValue: string | undefined) => !value.trim() || (prevValue !== undefined && value.trim() === prevValue.trim());
      if (untouched(f.name, prev?.title)) next.name = lead.title;
      // The link follows the package name unless it was typed by hand.
      if (!editing && (!slugTouched || untouched(f.slug, prev && slugify(prev.title)))) next.slug = slugify(next.name);
      if (untouched(f.description, prev && plainText(prev.description))) next.description = plainText(lead.description);
      return next;
    });
  };
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.courseIds.length === 0) return setError("Pick at least one course.");
    if (Number(form.originalPrice) <= Number(form.price)) return setError("The crossed-out price must be higher than the price.");
    setError(null);
    setSaving(true);
    try {
      const body = {
        name: form.name,
        slug: form.slug,
        description: form.description || null,
        accessDays: form.accessDays ? Number(form.accessDays) : null,
        videoHours: Number(form.videoHours),
        courseDurationDays: Number(form.courseDurationDays),
        features: form.features.split("\n").map((s) => s.trim()).filter(Boolean),
        courseIds: form.courseIds,
        price: Number(form.price),
        originalPrice: Number(form.originalPrice),
        accessFeatures: form.included,
        isActive: form.isActive,
        publishStart: form.publishStart ? new Date(form.publishStart).toISOString() : null,
        publishEnd: form.publishEnd ? new Date(form.publishEnd).toISOString() : null,
        sortOrder: form.sortOrder ? Number(form.sortOrder) : 0,
      };
      if (editing) await apiRequest("PUT", `/api/admin/packages/${editing.id}`, body);
      else await apiRequest("POST", "/api/admin/packages", body);
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/packages"] });
      toast({ title: editing ? "Package updated" : "Package created", description: form.name });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className={DIALOG}>
        <div className="px-6 pb-2 pt-6">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
              {editing ? (
                <>
                  Edit package
                </>
              ) : (
                <>
                  New package
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-sm text-ui-dim">
              Pick one course, or several to sell as a bundle. Buyers get them right after paying.
            </DialogDescription>
          </DialogHeader>
        </div>
        <form id="package-form" className="pkg-form" onSubmit={save}>
          <div className="pkg-field wide" role="group" aria-labelledby="pkg-courses-label">
            <span id="pkg-courses-label">
              Courses * {form.courseIds.length > 1 ? <em className="pkg-count">Bundle of {form.courseIds.length}</em> : null}
            </span>
            <div className="pkg-courses">
              {courses.map((c) => {
                const on = form.courseIds.includes(c.id);
                return (
                  <button key={c.id} type="button" role="checkbox" aria-checked={on} className={cn(on && "on")} onClick={() => toggleCourse(c.id)}>
                    <i aria-hidden>{on ? <Check size={13} strokeWidth={3} /> : null}</i>
                    <span>{c.title}</span>
                  </button>
                );
              })}
            </div>
            <small>
              {courses.length === 0
                ? "No courses yet. Create one under Academics → Courses first."
                : editing && editing.paidOrders > 0
                  ? "Changes apply to new buyers. Existing buyers keep what they paid for."
                  : "The first course you pick fills in the name and description."}
            </small>
          </div>
          {hadFeatures ? (
            <div className="pkg-field wide" role="group" aria-labelledby="pkg-plan-label">
              <span id="pkg-plan-label">Features included</span>
              <PlanPicker value={form.included} onChange={(next) => set("included", next)} />
              <small>Features now sell on their own in the Plans tab. Pick Spark to sell only the course here.</small>
            </div>
          ) : null}
          <Field label="Name *" wide>
            <input
              required
              value={form.name}
              onChange={(e) => {
                set("name", e.target.value);
                if (!slugTouched) set("slug", slugify(e.target.value));
              }}
            />
          </Field>
          <Field
            label="Checkout link *"
            wide
            hint={
              <>
                Buyers pay at <code>{window.location.origin}/checkout/{form.slug || "…"}</code>
                {editing && editing.slug !== form.slug ? <b className="pkg-warn"> Changing this breaks links already shared.</b> : null}
              </>
            }
          >
            <input
              required
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
            />
          </Field>
          <Field label="Price (₹) *">
            <input type="number" min="1" step="0.01" required value={form.price} onChange={(e) => set("price", e.target.value)} />
          </Field>
          <Field label="Original price, crossed out (₹) *">
            <input type="number" min="1" step="0.01" required value={form.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} />
          </Field>
          <Field label="Hours of videos *">
            <input type="number" min="0.5" step="0.5" required value={form.videoHours} onChange={(e) => set("videoHours", e.target.value)} />
          </Field>
          <Field label="Course duration (days) *">
            <input type="number" min="1" step="1" required value={form.courseDurationDays} onChange={(e) => set("courseDurationDays", e.target.value)} />
          </Field>
          <Field label="Access days" hint="Empty = lifetime access">
            <input type="number" min="1" step="1" value={form.accessDays} onChange={(e) => set("accessDays", e.target.value)} />
          </Field>
          <Field label="Display order">
            <input type="number" min="0" step="1" value={form.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
          </Field>
          <Field label="Sale starts">
            <input type="datetime-local" value={form.publishStart} onChange={(e) => set("publishStart", e.target.value)} />
          </Field>
          <Field label="Sale ends">
            <input type="datetime-local" value={form.publishEnd} onChange={(e) => set("publishEnd", e.target.value)} />
          </Field>
          <p className="pkg-help">Buyers can only pay between these times, e.g. a launch offer. Leave both empty to sell any time.</p>
          <Field
            label="Description"
            wide
            hint={
              <span className={cn(descWords > DESCRIPTION_MAX_WORDS && "pkg-warn")}>
                {descWords} / {DESCRIPTION_MAX_WORDS} words
              </span>
            }
          >
            <textarea rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Highlights, one per line" wide>
            <textarea rows={3} placeholder={"Recorded videos\nHinglish"} value={form.features} onChange={(e) => set("features", e.target.value)} />
          </Field>
          <button
            type="button"
            role="switch"
            aria-checked={form.isActive}
            className={cn("pkg-switch", form.isActive && "on")}
            onClick={() => set("isActive", !form.isActive)}
          >
            <i aria-hidden />
            <span>
              <b>{form.isActive ? "On sale" : "Off"}</b>
              <small>Turn off to stop new purchases. Existing buyers keep access.</small>
            </span>
          </button>
          {error ? (
            <div className="pkg-error">
              <TriangleAlert size={16} aria-hidden /> {error.replace(/^\d{3}:\s*/, "")}
            </div>
          ) : null}
        </form>
        <div className="flex gap-2 px-6 pb-6 pt-4">
          <button type="button" className="tex-btn ghost flex-1" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="package-form" className="tex-btn lime flex-1" disabled={saving}>
            {saving ? "Saving..." : editing ? "Save changes" : "Create package"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function packageStatus(p: AdminPackage) {
  if (!p.isActive) return { label: "Off", tone: "muted" };
  if (p.onSale) return { label: "On sale", tone: "lime" };
  return { label: "Scheduled / ended", tone: "amber" };
}

function PackagesTab({
  packages,
  isLoading,
  search,
  courses,
  onEdit,
}: {
  packages: AdminPackage[];
  isLoading: boolean;
  search: string;
  courses: Course[];
  onEdit: (p: AdminPackage) => void;
}) {
  const { toast } = useToast();
  const term = search.trim().toLowerCase();
  const filtered = packages.filter((p) => !term || p.name.toLowerCase().includes(term) || p.slug.includes(term));
  const courseName = (id: number) => courses.find((c) => c.id === id)?.title ?? `Course #${id}`;

  const copyLink = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/checkout/${slug}`);
      toast({ title: "Checkout link copied", description: "Share it on WhatsApp, Instagram or your website." });
    } catch {
      toast({ title: "Couldn't copy", description: `${window.location.origin}/checkout/${slug}`, variant: "destructive" });
    }
  };

  if (isLoading) return <div className="cmt-skel" />;
  if (!filtered.length) {
    return (
      <div className="cmt-empty">
        <PackageIcon size={22} aria-hidden />
        <b>{term ? "Nothing matches" : "No packages yet"}</b>
        <p>{term ? "Try another name or link." : "Use New package above to start selling a course online."}</p>
      </div>
    );
  }

  return (
    <ul className="rpt-list pkg-rows">
      {filtered.map((p) => {
        const status = packageStatus(p);
        const off = p.originalPrice ? Math.round((1 - p.price / p.originalPrice) * 100) : 0;
        return (
          <li key={p.id}>
            <span className="cmt-file-ic lime">
              <PackageIcon size={18} aria-hidden />
            </span>
            <div className="crt-row-copy">
              <b>
                {p.name}
                {openFeatures(p.accessFeatures).length ? <em className="pkg-count">With {planLabel(p.accessFeatures)}</em> : null}
                {p.courseIds.length > 1 ? <em className="pkg-count">{p.courseIds.length} courses</em> : null}
              </b>
              <small>
                /checkout/{p.slug} · {p.courseIds.length ? p.courseIds.map(courseName).join(" + ") : "No course"}
              </small>
            </div>
            <div className="pkg-price">
              <b>{inr(p.price)}</b>
              {p.originalPrice ? (
                <small>
                  <s>{inr(p.originalPrice)}</s> {off}% off
                </small>
              ) : null}
            </div>
            <div className="pkg-meta">
              <b>{p.accessDays ? `${p.accessDays} days` : "Lifetime"}</b>
              <small>{[p.videoHours && `${p.videoHours} hrs`, p.courseDurationDays && `${p.courseDurationDays}-day course`].filter(Boolean).join(" · ")}</small>
            </div>
            <div className="pkg-meta">
              <b>{p.paidOrders} sold</b>
              <small>{inr(p.revenue)}</small>
            </div>
            <span className={cn("res-chip", status.tone)}>{status.label}</span>
            <div className="crt-row-actions">
              <button type="button" className="crt-icon" onClick={() => copyLink(p.slug)} aria-label={`Copy link for ${p.name}`} title="Copy checkout link">
                <Copy size={16} aria-hidden />
              </button>
              <a className="crt-icon" href={`/checkout/${p.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`Open checkout for ${p.name}`} title="Open checkout page">
                <ExternalLink size={16} aria-hidden />
              </a>
              <button type="button" className="crt-icon" onClick={() => onEdit(p)} aria-label={`Edit ${p.name}`} title="Edit">
                <Pencil size={16} aria-hidden />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type PlanRow = {
  id: PlanId;
  questions: number;
  slug: string | null;
  isActive: boolean;
  price: number | null;
  originalPrice: number | null;
  accessDays: number | null;
};
type PlanSettings = { plans: PlanRow[]; comboPercent: number };
type PlanDraft = Record<"questions" | "price" | "originalPrice" | "accessDays", string> & { id: PlanId; isActive: boolean };

const draftOf = (p: PlanRow): PlanDraft => ({
  id: p.id,
  isActive: p.isActive,
  questions: String(p.questions),
  price: p.price === null ? "" : String(p.price),
  originalPrice: p.originalPrice === null ? "" : String(p.originalPrice),
  accessDays: p.accessDays === null ? "" : String(p.accessDays),
});

function PlansForm({ saved }: { saved: PlanSettings }) {
  const { toast } = useToast();
  const [rows, setRows] = useState(() => saved.plans.map(draftOf));
  const [combo, setCombo] = useState(String(saved.comboPercent));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = combo !== String(saved.comboPercent) || JSON.stringify(rows) !== JSON.stringify(saved.plans.map(draftOf));
  const put = (id: PlanId, patch: Partial<PlanDraft>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const num = (s: string) => (s.trim() ? Number(s) : null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await apiRequest("PUT", "/api/admin/plans", {
        comboPercent: Number(combo || 0),
        plans: rows.map((r) => ({
          id: r.id,
          isActive: r.isActive,
          questions: num(r.questions),
          price: num(r.price),
          originalPrice: num(r.originalPrice),
          accessDays: num(r.accessDays),
        })),
      });
      const next = (await res.json()) as PlanSettings;
      setRows(next.plans.map(draftOf));
      setCombo(String(next.comboPercent));
      queryClient.setQueryData(["/api/admin/plans"], next);
      toast({ title: "Plans saved", description: "Limits apply right away. Prices apply to new buyers." });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="pls" onSubmit={save}>
      <p className="pls-lead">A plan adds features to every course the student has. Spark is free with any course.</p>
      <div className="pls-head" aria-hidden>
        <span>Plan</span>
        <span>{ASSISTANT} questions a day</span>
        <span>Price (₹)</span>
        <span>Crossed out (₹)</span>
        <span>Lasts (days)</span>
        <span>On sale</span>
      </div>
      {rows.map((r) => {
        const plan = plans.find((p) => p.id === r.id)!;
        const input = (key: "questions" | "price" | "originalPrice" | "accessDays", label: string, extra: React.InputHTMLAttributes<HTMLInputElement>) => (
          <label className={`pls-${key}`}>
            <span>{label}</span>
            <input type="number" step="1" min="1" aria-label={`${plan.label}: ${label}`} value={r[key]} onChange={(e) => put(r.id, { [key]: e.target.value })} {...extra} />
          </label>
        );
        return (
          <div key={r.id} className="pls-row" role="group" aria-label={plan.label}>
            <div className="pls-name">
              <b>{plan.label}</b>
              <small>{plan.hint}</small>
            </div>
            {input("questions", `${ASSISTANT} questions a day`, { required: true, min: 0, max: 1000 })}
            {r.id === "basic" ? (
              <span className="pls-free">Free with every course</span>
            ) : (
              <>
                {input("price", "Price (₹)", { step: "0.01", required: r.isActive })}
                {input("originalPrice", "Crossed out (₹)", { step: "0.01", placeholder: "None" })}
                {input("accessDays", "Lasts (days)", { placeholder: "Lifetime" })}
                <button
                  type="button"
                  role="switch"
                  aria-checked={r.isActive}
                  aria-label={`${plan.label} on sale`}
                  className={cn("pkg-switch bare", r.isActive && "on")}
                  onClick={() => put(r.id, { isActive: !r.isActive })}
                >
                  <i aria-hidden />
                </button>
              </>
            )}
          </div>
        );
      })}
      <label className="pls-combo">
        <span>
          <b>Discount with a course (%)</b>
          <small>Off the plan when it's bought together with a course. 0 = no discount.</small>
        </span>
        <input type="number" min="0" max="90" step="1" required value={combo} onChange={(e) => setCombo(e.target.value)} />
      </label>
      {error ? (
        <div className="pkg-error">
          <TriangleAlert size={16} aria-hidden /> {error}
        </div>
      ) : null}
      <button type="submit" className="tex-btn lime" disabled={saving || !changed}>
        {saving ? "Saving..." : "Save plans"}
      </button>
    </form>
  );
}

function PlansTab() {
  const { data, isError, refetch } = useQuery<PlanSettings>({ queryKey: ["/api/admin/plans"] });
  if (data) return <PlansForm saved={data} />;
  if (!isError) return <div className="cmt-skel" />;
  return (
    <div className="cmt-empty">
      <b>Couldn't load the plans</b>
      <button type="button" className="tex-btn ghost" onClick={() => refetch()}>
        Try again
      </button>
    </div>
  );
}

const METHOD: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI" };
const methodLabel = (m: string | null) => (m ? METHOD[m] ?? m : "—");

const YEARS = [2025, 2026, 2027, 2028, 2029, 2030];
const PAGE = 15;

function OrdersTab({ orders, isLoading, search }: { orders: AdminOrder[]; isLoading: boolean; search: string }) {
  const [status, setStatus] = useState<string>("all");
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [month, setMonth] = useState<string>("all");
  const [shown, setShown] = useState(PAGE);
  const inPeriod = (o: AdminOrder) => {
    const key = monthKey(o.paidAt ?? o.createdAt);
    if (year === "all") return true;
    return key.startsWith(`${year}-`) && (month === "all" || key.endsWith(`-${month}`));
  };
  const term = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      orders.filter(
        (o) =>
          (status === "all" || o.status === status) &&
          inPeriod(o) &&
          (!term ||
            `${o.firstName} ${o.lastName}`.toLowerCase().includes(term) ||
            o.email.toLowerCase().includes(term) ||
            o.mobileNumber.includes(term) ||
            o.packageName.toLowerCase().includes(term) ||
            (o.razorpayPaymentId ?? "").toLowerCase().includes(term)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, status, year, month, term],
  );
  const paid = orders.filter((o) => o.status === "paid" && inPeriod(o));
  const periodLabel = year === "all" ? "All years" : month === "all" ? year : monthLabel(`${year}-${month}`);

  if (isLoading) return <div className="cmt-skel" />;

  return (
    <div className="pkg-orders">
      <div className="pkg-filters">
        <p className="pkg-sum">
          {periodLabel}: <b>{paid.length}</b> paid · <b>{inr(paid.reduce((s, o) => s + o.amount, 0))}</b> collected
        </p>
        <div className="pkg-selects">
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              if (e.target.value === "all") setMonth("all");
            }}
          >
            <option value="all">All years</option>
            {YEARS.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
          <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} disabled={year === "all"}>
            <option value="all">All months</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={String(i + 1).padStart(2, "0")}>
                {name}
              </option>
            ))}
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="paid">Paid</option>
            <option value="failed">Failed</option>
            <option value="created">Not completed</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>
      </div>

      {filtered.length ? (
        <>
          <ul className="rpt-list pkg-rows">
            {filtered.slice(0, shown).map((o) => {
              const s = ORDER_STATUS[o.status] ?? ORDER_STATUS.created;
              return (
                <li key={o.id}>
                  <span className="crt-avatar">{`${o.firstName?.[0] ?? ""}${o.lastName?.[0] ?? ""}`.toUpperCase() || "?"}</span>
                  <div className="crt-row-copy">
                    <b>
                      <a href={`/admin/students/${o.buyerId}`}>
                        {o.firstName} {o.lastName}
                      </a>
                    </b>
                    <small>
                      {o.packageName} · #{o.id} · {fmtDate(o.paidAt ?? o.createdAt)}
                    </small>
                    {o.status === "failed" && o.failureReason ? <small className="pkg-fail">{o.failureReason}</small> : null}
                  </div>
                  <div className="pkg-meta">
                    <b>{inr(o.amount)}</b>
                    <small>{methodLabel(o.paymentMethod)}</small>
                  </div>
                  <div className="pkg-meta">
                    <b>{o.status === "paid" ? (o.accessExpiresAt ? fmtDate(o.accessExpiresAt).split(",")[0] : "Lifetime") : "—"}</b>
                    <small>Access until</small>
                  </div>
                  <span className={cn("res-chip", s.tone)} title={o.failureReason || o.razorpayPaymentId || undefined}>
                    {s.label}
                  </span>
                </li>
              );
            })}
          </ul>
          {filtered.length > shown ? (
            <button type="button" className="tex-btn ghost pkg-more" onClick={() => setShown((n) => n + PAGE)}>
              Show more ({filtered.length - shown} left)
            </button>
          ) : null}
        </>
      ) : (
        <div className="cmt-empty">
          <Receipt size={22} aria-hidden />
          <b>No transactions</b>
          <p>
            {term || status !== "all" || month !== "all"
              ? "Nothing matches these filters."
              : orders.length && year !== "all"
                ? `No transactions in ${year}.`
                : "Transactions appear here when someone checks out."}
          </p>
        </div>
      )}
    </div>
  );
}

export default function AdminPackagesPage() {
  const [tab, setTab] = useState<"packages" | "plans" | "orders">(() => (new URLSearchParams(window.location.search).get("tab") === "orders" ? "orders" : "packages"));
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AdminPackage | null>(null);
  const { data: courses = [] } = useQuery<Course[]>({ queryKey: ["/api/courses"] });
  const { data: packages = [], isLoading: loadingPackages } = useQuery<AdminPackage[]>({ queryKey: ["/api/admin/packages"] });
  const { data: orders = [], isLoading: loadingOrders } = useQuery<AdminOrder[]>({ queryKey: ["/api/admin/orders"] });

  const stats = useMemo(() => {
    const thisMonth = monthKey(new Date().toISOString());
    const paidMonth = orders.filter((o) => o.status === "paid" && monthKey(o.paidAt ?? o.createdAt) === thisMonth);
    return {
      revenue: paidMonth.reduce((s, o) => s + o.amount, 0),
      paidMonth: paidMonth.length,
      onSale: packages.filter((p) => p.onSale).length,
      failed: orders.filter((o) => o.status === "failed" || o.status === "created").length,
    };
  }, [orders, packages]);

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  return (
    <DashboardLayout>
      <div className="dsh res pkg">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
            </div>
            <h1 className="res-title">
              Packages & sales
            </h1>
          </div>
          <HeaderIconButton label="New package" icon={<Plus strokeWidth={2.4} aria-hidden />} onClick={openNew} />
          <FactLine
            items={[
              [loadingOrders ? "—" : inr(stats.revenue), "collected this month"],
              [loadingOrders ? "—" : stats.paidMonth, stats.paidMonth === 1 ? "paid order" : "paid orders"],
              [loadingOrders ? "—" : stats.failed, "not completed"],
              [loadingPackages ? "—" : `${stats.onSale} of ${packages.length}`, "packages on sale"],
            ]}
          />
        </header>

        <section className="dsh-card pkg-card">
          <div className="cmt-card-head">
            <div className="crt-tabs" role="tablist" aria-label="View">
              <button type="button" role="tab" aria-selected={tab === "packages"} className={cn(tab === "packages" && "on")} onClick={() => setTab("packages")}>
                <PackageIcon size={14} aria-hidden /> Packages
              </button>
              <button type="button" role="tab" aria-selected={tab === "plans"} className={cn(tab === "plans" && "on")} onClick={() => setTab("plans")}>
                <Layers size={14} aria-hidden /> Plans
              </button>
              <button type="button" role="tab" aria-selected={tab === "orders"} className={cn(tab === "orders" && "on")} onClick={() => setTab("orders")}>
                <IndianRupee size={14} aria-hidden /> Transactions
              </button>
            </div>
            {tab === "plans" ? null : <label className="res-search crt-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === "packages" ? "Search packages..." : "Buyer, email, phone, payment ID..."}
                aria-label="Search"
              />
            </label>}
          </div>
          {tab === "packages" ? (
            <PackagesTab
              packages={packages}
              isLoading={loadingPackages}
              search={search}
              courses={courses}
              onEdit={(p) => {
                setEditing(p);
                setDialogOpen(true);
              }}
            />
          ) : tab === "plans" ? (
            <PlansTab />
          ) : (
            <OrdersTab orders={orders} isLoading={loadingOrders} search={search} />
          )}
        </section>

        <PackageDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} courses={courses} />
      </div>
    </DashboardLayout>
  );
}
