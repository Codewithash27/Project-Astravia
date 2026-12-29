import { useId } from "react";
import type { PlanId } from "@shared/plans";

/** Rim (light, dark) and face (light, dark) of each medal: bronze, silver, gold. */
const metal: Record<PlanId, { rim: [string, string]; face: [string, string]; bars: number }> = {
  basic: { rim: ["#f0bd92", "#8a5230"], face: ["#2f93ab", "#114355"], bars: 1 },
  plus: { rim: ["#f7f9fc", "#7f8a9b"], face: ["#7b67d6", "#32246f"], bars: 2 },
  premium: { rim: ["#ffe6a0", "#a8741a"], face: ["#17a673", "#064a36"], bars: 3 },
};

const hexagon = (r: number, turn = 0) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((i * 60 - 90 + turn) * Math.PI) / 180;
    return `${(32 + r * Math.cos(a)).toFixed(2)},${(32 + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");

/** The medal for a plan: one bar for Spark, two for Flow, three for Elite. Always shown next to the plan's name. */
export function PlanEmblem({ plan, size = 22 }: { plan: PlanId; size?: number }) {
  const id = useId().replace(/:/g, "");
  const { rim, face, bars } = metal[plan];
  const top = 32 - ((bars - 1) * 9) / 2 - 4;
  return (
    <svg className="plan-emblem" width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}r`} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor={rim[0]} />
          <stop offset="1" stopColor={rim[1]} />
        </linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={face[0]} />
          <stop offset="1" stopColor={face[1]} />
        </linearGradient>
      </defs>
      {/* Elite gets a second plate behind, which gives it twelve points. */}
      {plan === "premium" ? <polygon points={hexagon(31, 30)} fill={rim[1]} /> : null}
      <polygon points={hexagon(31)} fill={`url(#${id}r)`} strokeLinejoin="round" />
      <polygon points={hexagon(25)} fill={rim[1]} />
      <polygon points={hexagon(23.5)} fill={`url(#${id}f)`} />
      <path d="M32 8.5 11.65 20.25v23.5L32 32Z" fill="#fff" opacity="0.13" />
      {Array.from({ length: bars }, (_, i) => (
        <path
          key={i}
          d={`M21 ${top + i * 9 + 6} 32 ${top + i * 9} 43 ${top + i * 9 + 6}`}
          fill="none"
          stroke={rim[0]}
          strokeWidth="5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
