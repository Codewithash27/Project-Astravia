import type { ReactNode } from "react";

/** A plain sentence of figures under a page heading, for pages where big number cards would say too little. */
export function FactLine({ items }: { items: Array<[value: ReactNode, label: string] | null> }) {
  const shown = items.filter((item): item is [ReactNode, string] => item !== null);
  return (
    <p className="fact-line">
      {shown.map(([value, label]) => (
        <span key={label}>
          <b>{value}</b> {label}
        </span>
      ))}
    </p>
  );
}
