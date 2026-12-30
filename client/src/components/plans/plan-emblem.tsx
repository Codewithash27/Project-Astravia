import type { PlanId } from "@shared/plans";
import spark from "@/assets/medals/spark.webp";
import flow from "@/assets/medals/flow.webp";
import elite from "@/assets/medals/elite.webp";

const medals: Record<PlanId, string> = { basic: spark, plus: flow, premium: elite };

/** The medal for a plan: bronze with one bar, silver with two, gold with three. Always shown next to the plan's name. */
export function PlanEmblem({ plan, size = 22 }: { plan: PlanId; size?: number }) {
  return <img className="plan-emblem" src={medals[plan]} width={size} height={size} alt="" draggable={false} />;
}
