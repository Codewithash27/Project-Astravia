import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { ASSISTANT } from "@shared/brand";
import { plans } from "@shared/plans";
import { DIALOG, Field } from "./package-dialog";
import type { PlanRow, PlanSettings } from "./sales";

const text = (n: number | null) => (n === null ? "" : String(n));
const num = (s: string) => (s.trim() ? Number(s) : null);

/** Price, days and daily questions of one plan. Spark comes with a course and has no price of its own, only the questions. */
export function PlanDialog({ plan, comboPercent, onSave, onClose }: {
  plan: PlanRow;
  comboPercent: number;
  onSave: (patch: Partial<PlanRow>, comboPercent: number) => Promise<PlanSettings>;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const { label, hint } = plans.find((p) => p.id === plan.id)!;
  const basic = plan.id === "basic";
  const [form, setForm] = useState({ questions: text(plan.questions), price: text(plan.price), originalPrice: text(plan.originalPrice), accessDays: text(plan.accessDays), combo: text(comboPercent) });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = (key: keyof typeof form, extra: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input type="number" min="1" step="1" value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} {...extra} />
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const questions = Number(form.questions);
      await onSave(basic ? { questions } : { questions, price: num(form.price), originalPrice: num(form.originalPrice), accessDays: num(form.accessDays) }, basic ? comboPercent : Number(form.combo || 0));
      toast({ title: `${label} saved`, description: basic ? "The new limit applies right away." : "The limit applies right away, the price to new buyers." });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^\d{3}:\s*/, "") : "Could not save");
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className={DIALOG}>
        <div className="px-6 pb-2 pt-6">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">Edit {label}</DialogTitle>
            <DialogDescription className="text-sm text-ui-dim">{basic ? "The basic plan. It comes with every course." : `${hint}, in every course the student has.`}</DialogDescription>
          </DialogHeader>
        </div>
        <form id="plan-form" className="pkg-form" onSubmit={save}>
          {basic ? null : (
            <>
              <Field label="Price (₹) *">{input("price", { step: "0.01", required: true })}</Field>
              <Field label="Original price, crossed out (₹)" hint="Empty = no crossed-out price">{input("originalPrice", { step: "0.01" })}</Field>
              <Field label="Lasts (days)" hint="Empty = lifetime access">{input("accessDays", {})}</Field>
            </>
          )}
          <Field label={`${ASSISTANT} questions a day *`}>{input("questions", { required: true, min: 0, max: 1000 })}</Field>
          {basic ? null : (
            <Field label="Discount with a course (%)" wide hint="Off when it is bought together with a course. The same for Flow and Elite. 0 = no discount.">
              {input("combo", { required: true, min: 0, max: 90 })}
            </Field>
          )}
          {error ? <div className="pkg-error" role="alert"><TriangleAlert size={16} aria-hidden /> {error}</div> : null}
        </form>
        <div className="flex gap-2 px-6 pb-6 pt-4">
          <button type="button" className="tex-btn ghost flex-1" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" form="plan-form" className="tex-btn lime flex-1" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
