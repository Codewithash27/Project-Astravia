import { useId } from "react";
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

/** The logo: a letter A folded from one ribbon, lime in front and violet behind. */
export function BrandGlyph({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg className={cn("kv-glyph", className)} viewBox="0 0 48 48" fill="none" aria-hidden>
      <defs>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ecff9a" />
          <stop offset="1" stopColor="#b6e31c" />
        </linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#b3a9ff" />
          <stop offset="1" stopColor="#6a58f5" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id}v)`} d="M24.6 7.2c1.5 0 2.8.9 3.4 2.3l11.6 27.3c1 2.4-.7 5-3.3 5h-2.6c-1.5 0-2.8-.9-3.3-2.2L19.2 12.4c-1-2.4.8-5.2 3.4-5.2z" />
      <path fill={`url(#${id}l)`} d="M23 7.2c1.9 0 3.3 1.2 3.9 2.7.4 1.1.4 2.3 0 3.4L17.5 39.5c-.5 1.4-1.9 2.3-3.4 2.3h-2.5c-2.6 0-4.3-2.6-3.3-5L19.7 9.5c.6-1.4 1.8-2.3 3.3-2.3z" />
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
