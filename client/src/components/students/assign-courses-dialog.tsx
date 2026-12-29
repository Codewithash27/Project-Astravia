import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Loader2, Lock, Search, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

type CourseRow = {
  id: number;
  title: string;
  level?: string | null;
  duration?: number | string | null;
};

type AssignCoursesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentLabel: string;
  courses: CourseRow[];
  selectedIds: number[];
  initialIds: number[];
  lockedIds: number[];
  /** Why each locked id is locked ("batch" / "package"). */
  lockedSources?: Record<number, string[]>;
  isLoading: boolean;
  isSaving: boolean;
  onToggle: (courseId: number, checked: boolean) => void;
  onSave: () => void;
};

/** Chip text for a locked row: why the admin can't untick it. */
const lockLabel = (sources?: string[]) =>
  sources?.includes("package") ? (sources.includes("batch") ? "Paid · Batch" : "Paid") : "Batch";

export function AssignCoursesDialog({
  open,
  onOpenChange,
  studentLabel,
  courses,
  selectedIds,
  initialIds,
  lockedIds,
  lockedSources,
  isLoading,
  isSaving,
  onToggle,
  onSave,
}: AssignCoursesDialogProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "selected" | "open">("all");
  const locked = useMemo(() => new Set(lockedIds.map(Number)), [lockedIds]);
  const selected = useMemo(() => new Set(selectedIds.map(Number)), [selectedIds]);
  const initial = useMemo(() => new Set(initialIds.map(Number)), [initialIds]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setTab("all");
    }
  }, [open]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return courses.filter((course) => {
      const id = Number(course.id);
      if (tab === "selected" && !selected.has(id)) return false;
      if (tab === "open" && initial.has(id)) return false;
      if (!needle) return true;
      return course.title.toLowerCase().includes(needle);
    });
  }, [courses, query, tab, selected, initial]);

  const toAdd = selectedIds.filter((id) => !initial.has(Number(id))).length;
  const toRemove = initialIds.filter((id) => !selected.has(Number(id)) && !locked.has(Number(id))).length;
  const unchanged = toAdd === 0 && toRemove === 0;
  const ratio = courses.length === 0 ? 0 : Math.round((selectedIds.length / courses.length) * 100);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[600px] gap-0 overflow-hidden rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden">
        <div className="flex items-start gap-4 px-6 pb-5 pt-6">
          <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-ui-accent text-ui-on">
            <BookOpen className="h-6 w-6" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium leading-none tracking-[-0.03em] text-ui-ink">
              Assign courses
            </DialogTitle>
            <DialogDescription className="mt-2 text-sm leading-5 text-ui-dim">
              Choose courses for {studentLabel}. Courses from a batch or a payment stay locked.
            </DialogDescription>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => onOpenChange(false)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ui-veil/10 bg-ui-field text-ui-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="border-t border-ui-veil/[0.09] bg-ui-page px-6 py-4">
          <div className="flex items-end justify-between gap-3">
            <p className="text-ui-ink">
              <span className="font-[Fraunces,Georgia,serif] text-4xl font-medium leading-none">
                {selectedIds.length}
              </span>
              <span className="ml-2 text-sm text-ui-dim">of {courses.length} selected</span>
            </p>
            {lockedIds.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ui-amber/15 px-3 py-1 text-[12px] font-extrabold uppercase tracking-wide text-ui-amber">
                <Lock className="h-3 w-3" aria-hidden />
                {lockedIds.length} locked
              </span>
            ) : null}
          </div>
          <div
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-ui-veil/10"
            role="img"
            aria-label={`${ratio}% selected`}
          >
            <span className="block h-full rounded-full bg-ui-accent" style={{ width: `${ratio}%` }} />
          </div>
        </div>

        <div className="px-6 pt-4">
          <label className="flex h-[50px] items-center gap-2 rounded-2xl border border-transparent bg-ui-field px-4 focus-within:border-ui-accent">
            <Search className="h-4 w-4 shrink-0 text-ui-dim" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search course title"
              aria-label="Search courses"
              className="h-full w-full bg-transparent text-sm text-ui-ink outline-none placeholder:text-ui-dim"
            />
          </label>
        </div>

        <div className="flex items-center gap-2 px-6 py-3">
          <div className="flex rounded-full bg-ui-field p-1" role="tablist" aria-label="Filter courses">
            {(
              [
                ["all", "All"],
                ["selected", "Selected"],
                ["open", "Not enrolled"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-full px-3 py-1.5 text-xs font-extrabold focus-visible:outline focus-visible:outline-2 focus-visible:outline-ui-accent ${
                  tab === id ? "bg-ui-accent text-ui-on" : "text-ui-dim"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[min(360px,38vh)] space-y-2 overflow-y-auto px-6 pb-4 [scrollbar-width:thin]">
          {isLoading ? (
            [0, 1, 2, 3].map((row) => (
              <div key={row} className="h-[68px] animate-pulse rounded-2xl bg-ui-field" />
            ))
          ) : filtered.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="font-[Fraunces,Georgia,serif] text-2xl text-ui-ink">No courses match</p>
            </div>
          ) : (
            filtered.map((course) => {
              const id = Number(course.id);
              const isLocked = locked.has(id);
              const isSelected = selected.has(id) || isLocked;
              const enrolled = initial.has(id);
              return (
                <button
                  key={id}
                  type="button"
                  role="checkbox"
                  aria-checked={isSelected}
                  disabled={isLocked}
                  onClick={() => onToggle(id, !isSelected)}
                  className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent ${
                    isLocked
                      ? "cursor-not-allowed border-ui-veil/[0.06] bg-ui-card"
                      : isSelected
                        ? "border-ui-accent/30 bg-ui-accent/[0.06] hover:bg-ui-accent/10"
                        : "border-ui-veil/[0.06] bg-ui-card hover:bg-ui-field"
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ui-violet/20 text-ui-violet">
                    <BookOpen className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ui-ink">{course.title}</span>
                    {course.level ? (
                      <span className="block truncate text-xs capitalize text-ui-dim">{course.level}</span>
                    ) : null}
                  </span>
                  {isLocked ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ui-amber/15 px-2 py-1 text-[12px] font-extrabold uppercase tracking-wide text-ui-amber">
                      <Lock className="h-3 w-3" aria-hidden />
                      {lockLabel(lockedSources?.[id])}
                    </span>
                  ) : enrolled ? (
                    <span className="shrink-0 rounded-full bg-ui-cyan/15 px-2 py-1 text-[12px] font-extrabold uppercase tracking-wide text-ui-cyan">
                      Enrolled
                    </span>
                  ) : null}
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      isLocked
                        ? "bg-ui-dim text-ui-on"
                        : isSelected
                          ? "bg-ui-accent text-ui-on"
                          : "border border-ui-veil/15 bg-transparent"
                    }`}
                    aria-hidden
                  >
                    {isSelected ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-ui-veil/[0.09] bg-ui-page px-6 py-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-extrabold">
            {unchanged ? (
              <span className="text-ui-dim">No changes yet</span>
            ) : (
              <>
                {toAdd > 0 ? (
                  <span className="rounded-full bg-ui-accent/[0.12] px-2.5 py-1 text-ui-accent">+{toAdd} to add</span>
                ) : null}
                {toRemove > 0 ? (
                  <span className="rounded-full bg-ui-rose/[0.12] px-2.5 py-1 text-ui-rose">−{toRemove} to remove</span>
                ) : null}
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="h-12 min-w-[44px] rounded-full border border-ui-veil/[0.09] bg-ui-card px-5 text-sm font-extrabold text-ui-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={isLoading || isSaving || unchanged}
              className="inline-flex h-12 min-w-[44px] items-center gap-2 rounded-full bg-ui-accent px-5 text-sm font-extrabold text-ui-on hover:bg-ui-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              {isSaving ? "Saving…" : "Save enrollments"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
