import { Link } from "wouter";
import type { PlanId } from "@shared/plans";

export type Allowance = { plan: PlanId; limit: number; left: number };

/** "3 of 5 questions left today", with the way to more when they run low. */
export function QuestionsLeft({ plan, limit, left, onMore }: Allowance & { onMore?: () => void }) {
  return (
    <p className="cpb-left">
      {left} of {limit} questions left today
      {left <= 2 && plan !== "premium" ? (
        <>
          {" · "}
          <Link href="/student/shop?tab=features" className="plan-link" onClick={onMore}>
            Get more
          </Link>
        </>
      ) : null}
    </p>
  );
}
