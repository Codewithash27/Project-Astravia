import { useState } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { PlanPicker } from "@/components/courses/plan-picker";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { toLocalInput } from "@/lib/local-datetime";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { openFeatures, type CourseFeature } from "@shared/plans";
import type { AdminPackage, Course } from "./sales";

/** Course descriptions are rich text; keep plain words, capped at the package word limit. */
const plainText = (html: string | null | undefined) =>
  (html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 250).join(" ");

const DESCRIPTION_MAX_WORDS = 250;
const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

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

export const DIALOG =
  "max-h-[92vh] max-w-2xl gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden";

export function Field({ label, hint, wide, children }: { label: string; hint?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn("pkg-field", wide && "wide")}>
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function PackageDialog({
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
              <small>Features now sell on their own as Flow and Elite. Pick Spark to sell only the course here.</small>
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
