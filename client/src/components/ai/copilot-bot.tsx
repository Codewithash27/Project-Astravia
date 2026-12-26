import robotUrl from "@/assets/copilot/robot.webp";
import { cn } from "@/lib/utils";

/** A still of the copilot's 3D robot, for small sizes (styles: .aia-orb in index.css). */
export function CopilotBot({ size = 40, thinking = false, className }: { size?: number; thinking?: boolean; className?: string }) {
  return (
    <span className={cn("aia-orb", thinking && "think", className)} style={{ ["--s" as string]: `${size}px` }} aria-hidden>
      <img src={robotUrl} alt="" draggable={false} />
    </span>
  );
}
