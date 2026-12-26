import type { CSSProperties } from "react";

type StatCardProps = {
  label: string;
  value: string | number;
  hint: string;
  tone: "violet" | "cyan" | "amber" | "lime";
};

export function StatCard({ label, value, hint, tone }: StatCardProps) {
  const length = String(value).length;
  const long = length > 3;
  return (
    <article className={`dsh-kpi ${tone}${long ? " fit" : ""}`} style={long ? ({ "--len": length } as CSSProperties) : undefined}>
      <span className="k">{label}</span>
      <strong>{value}</strong>
      <p>{hint}</p>
      <span className="dsh-kpi-ring" aria-hidden />
    </article>
  );
}
