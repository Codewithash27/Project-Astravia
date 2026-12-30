import { useEffect, useId, useRef, useState } from "react";
import type { RoadPoint } from "@/lib/study-progress";

const day = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Lessons finished so far as a rising line; the planned part is dashed and ends at the finish date. */
export function RoadChart({ past, ahead, total, now }: { past: RoadPoint[]; ahead: RoadPoint[]; total: number; now: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const id = useId().replace(/:/g, "");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ w: Math.round(entry.contentRect.width), h: Math.round(entry.contentRect.height) }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { w, h } = size;
  const done = past[past.length - 1].count;
  const from = past[0].at;
  const finished = done >= total;
  const end = Math.max(finished ? past[past.length - 1].at : now, ahead[ahead.length - 1]?.at ?? 0, from + 86_400_000);
  const floor = h - 26;
  const x = (t: number) => 10 + ((t - from) / (end - from)) * (w - 30);
  const y = (n: number) => floor - (n / Math.max(total, 1)) * (floor - 20);
  const here = finished ? end : Math.max(now, past[past.length - 1].at);

  /** Flat at each lesson, so the line never dips between two of them. */
  const curve = (points: RoadPoint[]) =>
    points.map((p, i) => {
      if (!i) return `M${x(p.at).toFixed(1)} ${y(p.count).toFixed(1)}`;
      const q = points[i - 1];
      const mid = ((x(q.at) + x(p.at)) / 2).toFixed(1);
      return `C${mid} ${y(q.count).toFixed(1)} ${mid} ${y(p.count).toFixed(1)} ${x(p.at).toFixed(1)} ${y(p.count).toFixed(1)}`;
    }).join(" ");
  const line = curve([...past, { at: here, count: done }]);
  const plan = ahead.length ? curve([{ at: here, count: done }, ...ahead.filter((p) => p.at > here)]) : "";
  const goal = finished ? { at: here, count: done } : ahead[ahead.length - 1];
  // Dates along the bottom, left out where they would touch
  const labels = [{ t: from, text: day(from), anchor: "start" as const }, { t: here, text: finished ? day(here) : "Today", anchor: "middle" as const }];
  if (goal && !finished) labels.push({ t: goal.at, text: day(goal.at), anchor: "middle" as const });
  const shown = labels.filter((l, i) => i === 1 || Math.abs(x(l.t) - x(labels[1].t)) > (i === 0 ? 74 : 58));

  return (
    <div ref={box} className="hm-road" role="img" aria-label={`${done} of ${total} lessons finished${goal && !finished ? `, planned finish ${day(goal.at)}` : ""}`}>
      {w > 60 && h > 60 ? (
        <svg width={w} height={h}>
          <defs>
            <linearGradient id={`${id}a`} x2="0" y2="1">
              <stop stopColor="rgb(var(--hm-line))" stopOpacity=".42" />
              <stop offset="1" stopColor="rgb(var(--hm-line))" stopOpacity="0" />
            </linearGradient>
            <pattern id={`${id}h`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="1.600" height="8" fill="rgb(var(--c-veil) / .13)" />
            </pattern>
          </defs>
          {plan ? <path d={`${plan} V${floor} H${x(here)}Z`} fill={`url(#${id}h)`} /> : null}
          <path d={`${line} V${floor} H${x(from)}Z`} fill={`url(#${id}a)`} />
          <path d={`M10 ${floor}H${w - 20}`} stroke="rgb(var(--c-veil) / .13)" />
          {plan ? <path d={plan} fill="none" stroke="rgb(var(--c-ink) / .5)" strokeWidth="2.500" strokeDasharray="2 7" strokeLinecap="round" /> : null}
          <path d={line} fill="none" stroke="rgb(var(--hm-line))" strokeWidth="3.500" strokeLinecap="round" />
          {past.slice(1).map((p) => (
            <circle key={p.count} className="hm-dot" cx={x(p.at)} cy={y(p.count)} r="3.500">
              <title>{`${p.title}, ${day(p.at)}`}</title>
            </circle>
          ))}
          {finished ? null : (
            <>
              <path d={`M${x(here)} ${y(done)}V${floor}`} stroke="rgb(var(--c-ink) / .5)" />
              <circle cx={x(here)} cy={y(done)} r="12" fill="rgb(var(--c-ink) / .22)" />
              <circle cx={x(here)} cy={y(done)} r="7" fill="rgb(var(--c-ink))" />
            </>
          )}
          {goal ? (
            <g transform={`translate(${x(goal.at)} ${y(goal.count)})`}>
              <circle r="13" fill="rgb(var(--hm-gold))" />
              <path d="m-5 .5 3.600 3.600 6.800-7.600" fill="none" stroke="#1d1400" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : null}
          {shown.map((l) => (
            <text key={l.text} x={Math.min(Math.max(x(l.t), l.anchor === "middle" ? 22 : 0), w - 24)} y={h - 5} textAnchor={l.anchor} className={l.text === "Today" ? "now" : undefined}>
              {l.text}
            </text>
          ))}
        </svg>
      ) : null}
    </div>
  );
}
