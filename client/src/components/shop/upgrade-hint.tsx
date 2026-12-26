import { Link } from "wouter";
import { useShop } from "@/hooks/use-shop";
import type { CourseFeature } from "@shared/plans";

/** Ends a "not in your plan" message: a link to the shop when it sells the missing extra, else who to ask. */
export function UpgradeHint({ feature }: { feature: CourseFeature }) {
  const { canAdd } = useShop();
  return canAdd(feature) ? (
    <Link href="/student/shop?tab=features" className="plan-link">
      See plans that include it
    </Link>
  ) : (
    <>Talk to your institute about upgrading.</>
  );
}
