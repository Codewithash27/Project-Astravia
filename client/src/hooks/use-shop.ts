import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import type { CourseFeature, PlanId, SavedFeatures } from "@shared/plans";

export type ShopCourse = {
  id: number;
  title: string;
  description: string | null;
  difficulty: string | null;
  thumbnail: string | null;
  moduleCount: number;
  lessonCount: number;
};

/** Moving up from a plan already paid for: what is left to pay, what was taken off, and the unchanged end date. */
export type Upgrade = { price: number; credit: number; until: string | null };

type Offer = {
  slug: string;
  name: string;
  price: number;
  originalPrice: number | null;
  accessDays: number | null;
  /** Buying it would add nothing. */
  blocked: boolean;
  /** null = full price. */
  upgrade: Upgrade | null;
};

/** One course, or several sold together. */
export type CourseOffer = Offer & { courses: ShopCourse[]; ownedCount: number; accessFeatures: SavedFeatures };
export type ShopPlan = { id: PlanId; questions: number; offer: (Offer & { adds: CourseFeature[] }) | null };

export type Shop = {
  courses: CourseOffer[];
  plans: ShopPlan[];
  /** The plan that already covers every course they have; null without a course. */
  current: PlanId | null;
  currentUntil: string | null;
  /** Percent off a plan bought together with a course. */
  comboPercent: number;
};

export function useShop() {
  const { user } = useAuth();
  const query = useQuery<Shop>({ queryKey: ["/api/student/shop"], enabled: user?.role === "student" });
  return {
    ...query,
    /** Is a plan on sale that adds this feature to the courses they have? */
    canAdd: (feature: CourseFeature) => !!query.data?.plans.some((p) => p.offer?.adds.includes(feature)),
  };
}
