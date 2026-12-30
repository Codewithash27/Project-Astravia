import { ASSISTANT } from "./brand";

/**
 * Courses and plans are sold separately. A course opens its lessons; a plan adds features to every course
 * the student has. Spark comes free with any course, Flow and Elite are sold.
 *
 * Batches (and packages sold before this split) can also carry features of their own, for their courses only.
 */
export const courseFeatures = ["ai", "exams", "certificate", "practice", "studyplan"] as const;
export type CourseFeature = (typeof courseFeatures)[number];

/** "ai" is the biggest daily question limit: everyone with a course can ask, see assistantLimits. */
export const featureInfo: Record<CourseFeature, { label: string; hint: string }> = {
  ai: { label: `More ${ASSISTANT} questions`, hint: "The highest daily limit" },
  exams: { label: "Exams", hint: "Take the course's exams and see the marks" },
  certificate: { label: "Certificate", hint: "Issued when the course is finished" },
  practice: { label: "Practice test", hint: "Go over quiz questions again, mistakes first" },
  studyplan: { label: "Study plan", hint: "Pick a finish date and see what to study each day" },
};

export const plans = [
  { id: "basic", label: "Spark", hint: "Videos and notes", features: [] },
  { id: "plus", label: "Flow", hint: "Adds exams, certificates and practice tests", features: ["exams", "certificate", "practice"] },
  { id: "premium", label: "Elite", hint: `Adds a study plan and the most ${ASSISTANT} questions`, features: [...courseFeatures] },
] as const satisfies readonly { id: string; label: string; hint: string; features: readonly CourseFeature[] }[];

export type PlanId = (typeof plans)[number]["id"];

/** How many questions a day the assistant answers on each plan. Admins can change these. */
export type AssistantLimits = Record<PlanId, number>;
export const defaultLimits: AssistantLimits = { basic: 5, plus: 30, premium: 100 };

/** The limit that goes with a mix of features. */
export const limitPlan = (features: Iterable<CourseFeature>): PlanId => {
  const list = Array.from(features);
  return list.includes("ai") ? "premium" : list.length ? "plus" : "basic";
};

/** The biggest plan whose features someone has in every course; the assistant's top limit counts from one course on. */
export const planOf = (courses: Set<CourseFeature>[]) =>
  [...plans]
    .reverse()
    .find((p) => courses.length > 0 && p.features.every((f) => (f === "ai" ? courses.some((set) => set.has(f)) : courses.every((set) => set.has(f)))));

/** Saved lists use null for "everything", so a feature added later opens too. */
export type SavedFeatures = CourseFeature[] | null;

export const openFeatures = (saved: SavedFeatures | undefined): CourseFeature[] => saved ?? [...courseFeatures];

export function toSaved(picked: readonly CourseFeature[]): SavedFeatures {
  const list = courseFeatures.filter((f) => picked.includes(f));
  return list.length === courseFeatures.length ? null : list;
}

/** "Flow", or the features by name when the mix isn't one of the plans. */
export const planLabel = (saved: SavedFeatures | undefined) =>
  planFor(saved)?.label ?? openFeatures(saved).map((f) => featureInfo[f].label).join(" + ");

/** The plan with exactly these features, or undefined for a custom mix. */
export function planFor(saved: SavedFeatures | undefined) {
  const open = openFeatures(saved);
  return plans.find((p) => p.features.length === open.length && p.features.every((f) => open.includes(f)));
}
