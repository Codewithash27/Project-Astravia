import { useEffect, useState } from "react";
import { Check, Info } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  courseFeatures,
  featureInfo,
  openFeatures,
  planFor,
  plans,
  toSaved,
  type CourseFeature,
  type SavedFeatures,
} from "@shared/plans";

/** Spark / Flow / Elite, plus a switch per feature for any other mix. */
export function PlanPicker({ value, onChange }: { value: CourseFeature[]; onChange: (next: CourseFeature[]) => void }) {
  const current = planFor(toSaved(value))?.id;
  return (
    <div className="plp">
      <div className="plp-plans" role="radiogroup" aria-label="Plan">
        {plans.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={current === p.id}
            className={cn(current === p.id && "on")}
            onClick={() => onChange([...p.features])}
          >
            <b>{p.label}</b>
            <small>{p.hint}</small>
          </button>
        ))}
      </div>
      <div className="plp-list" role="group" aria-label="What is included">
        {courseFeatures.map((f) => {
          const on = value.includes(f);
          return (
            <button
              key={f}
              type="button"
              role="switch"
              aria-checked={on}
              className={cn("pkg-switch", on && "on")}
              onClick={() => onChange(on ? value.filter((x) => x !== f) : [...value, f])}
            >
              <i aria-hidden />
              <span>
                <b>{featureInfo[f].label}</b>
                <small>{featureInfo[f].hint}</small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  batchName: string;
  saved: SavedFeatures | undefined;
  saving: boolean;
  onSave: (features: CourseFeature[]) => void;
};

export function BatchPlanDialog({ open, onOpenChange, batchName, saved, saving, onSave }: Props) {
  const [picked, setPicked] = useState<CourseFeature[]>([]);

  useEffect(() => {
    if (open) setPicked(openFeatures(saved));
    // Only when it opens: a background refetch must not undo unsaved changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-h-[92dvh] max-w-lg gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)]">
        <div className="px-6 pb-2 pt-6">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="pr-8 font-[Fraunces,Georgia,serif] text-[24px] font-medium tracking-[-0.03em]">
              Batch plan
            </DialogTitle>
            <DialogDescription className="text-sm text-ui-dim">
              What students in {batchName} get besides the lessons.
            </DialogDescription>
          </DialogHeader>
          <PlanPicker value={picked} onChange={setPicked} />
          <p className="mac-note">
            <Info size={15} aria-hidden />
            Students who also have the course directly or through a package keep what that gives them.
          </p>
        </div>
        <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
          <button type="button" className="tex-btn ghost flex-1" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="tex-btn lime flex-1" disabled={saving} onClick={() => onSave(picked)}>
            {saving ? "Saving..." : "Save"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
