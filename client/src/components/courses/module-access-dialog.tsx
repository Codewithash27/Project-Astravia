import { useEffect, useState } from "react";
import { Check, Layers } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type CourseModule = { id: number; title: string; lessonCount: number };
export type ModuleMode = "inherit" | "all" | "pick";

/** "All modules" or "2 of 4 modules" for a list where null means all. */
export function moduleSummary(allowed: number[] | null, modules: CourseModule[]) {
  if (allowed === null) return "All modules";
  return `${modules.filter((m) => allowed.includes(m.id)).length} of ${modules.length} modules`;
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseTitle: string;
  /** Who this applies to, e.g. a batch or student name. */
  target: string;
  modules: CourseModule[];
  mode: ModuleMode;
  /** Modules ticked at the start; null = all. */
  selected: number[] | null;
  /** Set for a student: shows the "same as batch" choice with what it would open. */
  inheritLabel?: string;
  saving: boolean;
  onSave: (mode: ModuleMode, moduleIds: number[]) => void;
};

export function ModuleAccessDialog({
  open,
  onOpenChange,
  courseTitle,
  target,
  modules,
  mode: startMode,
  selected,
  inheritLabel,
  saving,
  onSave,
}: Props) {
  const [mode, setMode] = useState<ModuleMode>(startMode);
  const [picked, setPicked] = useState<number[]>([]);

  useEffect(() => {
    if (!open) return;
    setMode(startMode);
    setPicked(selected ?? modules.map((m) => m.id));
    // Only when it opens: a background refetch must not undo unsaved ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const modes: { id: ModuleMode; label: string; hint: string }[] = [
    ...(inheritLabel ? [{ id: "inherit" as const, label: "Default", hint: inheritLabel }] : []),
    { id: "all", label: "All modules", hint: "Includes modules you add later" },
    { id: "pick", label: "Choose modules", hint: "Only the ones you tick" },
  ];
  const toggle = (id: number) => setPicked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-h-[92dvh] max-w-lg gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)]">
        <div className="px-6 pb-2 pt-6">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="pr-8 font-[Fraunces,Georgia,serif] text-[24px] font-medium tracking-[-0.03em]">
              Module access
            </DialogTitle>
            <DialogDescription className="text-sm text-ui-dim">
              {courseTitle} · {target}
            </DialogDescription>
          </DialogHeader>
          <div className="mac-modes" role="radiogroup" aria-label="Which modules are open">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                className={cn(mode === m.id && "on")}
                onClick={() => setMode(m.id)}
              >
                <i aria-hidden />
                <span>
                  <b>{m.label}</b>
                  <small>{m.hint}</small>
                </span>
              </button>
            ))}
          </div>
          {mode === "pick" ? (
            <div className="pkg-courses mac-list" role="group" aria-label="Modules">
              {modules.map((m, index) => {
                const on = picked.includes(m.id);
                return (
                  <button key={m.id} type="button" role="checkbox" aria-checked={on} className={cn(on && "on")} onClick={() => toggle(m.id)}>
                    <i aria-hidden>{on ? <Check size={13} strokeWidth={3} /> : null}</i>
                    <span>
                      {index + 1}. {m.title}
                      <small>
                        {m.lessonCount} lesson{m.lessonCount === 1 ? "" : "s"}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
          <p className="mac-note">
            <Layers size={15} aria-hidden />
            Locked modules show a lock to the student. Progress counts only the open ones.
          </p>
        </div>
        <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
          <button type="button" className="tex-btn ghost flex-1" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="tex-btn lime flex-1"
            disabled={saving || (mode === "pick" && picked.length === 0)}
            onClick={() => onSave(mode, picked)}
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
