import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { planLabel, toSaved, type CourseFeature } from "@shared/plans";

/**
 * Tells student pages what a plan leaves out: `lacks(courseId, "exams")`.
 * Says no until the answer has loaded; the server does the real blocking.
 */
export function useStudentFeatures() {
  const { user } = useAuth();
  const { data } = useQuery<Record<string, CourseFeature[]>>({
    queryKey: ["/api/student/features"],
    enabled: user?.role === "student",
  });
  return {
    lacks: (courseId: number, feature: CourseFeature) => !!data?.[courseId] && !data[courseId].includes(feature),
    /** Is it open in at least one course? No until the answer has loaded, so a menu never shows a page and then takes it away. */
    hasAny: (feature: CourseFeature) => Object.values(data ?? {}).some((open) => open.includes(feature)),
    /** Does any course open something that isn't in this list? A batch can give one course more than the rest. */
    hasExtra: (list: readonly CourseFeature[]) => Object.values(data ?? {}).some((open) => open.some((f) => !list.includes(f))),
    /** Plan name to show for a course, or null until it's known. */
    planName: (courseId: number) => (data?.[courseId] ? planLabel(toSaved(data[courseId])) : null),
  };
}
