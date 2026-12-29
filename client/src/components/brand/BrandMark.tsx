import { BRAND_PARTS } from "@shared/brand";
import { cn } from "@/lib/utils";

type BrandMarkProps = {
  size?: "sm" | "md" | "lg";
  className?: string;
};

const sizeClass = {
  sm: "brand-mark brand-mark-sm",
  md: "brand-mark",
  lg: "brand-mark brand-mark-lg",
} as const;

const PIECES = [
  ["18.25,31.52 36.05,31.52 20.85,5.19 27.15,5.19 45.50,36.98 15.10,36.98", "#4fe0a0"],
  ["29.75,31.52 20.85,16.10 5.65,42.43 2.50,36.98 20.85,5.19 36.05,31.52", "#c9fbe4"],
  ["24.00,21.56 15.10,36.98 45.50,36.98 42.35,42.43 5.65,42.43 20.85,16.10", "#17845a"],
] as const;

/** The logo: a triangle that looks impossible to build, and reads as the letter A. */
export function BrandGlyph({ className }: { className?: string }) {
  return (
    <svg className={cn("kv-glyph", className)} viewBox="0 0 48 48" fill="none" strokeWidth="0.3" strokeLinejoin="round" aria-hidden>
      {PIECES.map(([points, colour]) => (
        <polygon key={colour} points={points} fill={colour} stroke={colour} />
      ))}
    </svg>
  );
}

export function BrandMark({ size = "md", className }: BrandMarkProps) {
  return (
    <span className={cn(sizeClass[size], "kv-anim", className)} aria-hidden>
      <BrandGlyph />
    </span>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("brand-wordmark", className)}>
      {BRAND_PARTS[0]}<i>{BRAND_PARTS[1]}</i>
    </span>
  );
}
