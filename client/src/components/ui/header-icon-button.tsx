import type { ReactNode } from "react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { cn } from "@/lib/utils";

type HeaderIconButtonProps = {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "lime" | "ghost";
};

/** Round icon-only action for page headers. The label shows on hover and is read by screen readers. */
export function HeaderIconButton({ label, icon, onClick, disabled, tone = "lime" }: HeaderIconButtonProps) {
  return (
    <ActionTooltip label={label} side="bottom" className="course-tip">
      <button
        type="button"
        className={cn("hib", tone)}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
      >
        {icon}
      </button>
    </ActionTooltip>
  );
}
