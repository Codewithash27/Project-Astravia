import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CopilotBot } from "./copilot-bot";
import type { RobotForm, RobotMood, startRobot } from "./copilot-robot";

/** The 3D robot. three.js loads only when this is on screen; without WebGL the flat drawing stands in. */
export function CopilotRobot({ form, size, mood = "idle", className }: { form: RobotForm; size: number; mood?: RobotMood; className?: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const robot = useRef<ReturnType<typeof startRobot> | null>(null);
  const latest = useRef(mood);
  latest.current = mood;
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");

  useEffect(() => {
    let gone = false;
    import("./copilot-robot")
      .then(({ startRobot }) => {
        if (gone || !host.current) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        robot.current = startRobot(host.current, size, calm, form);
        robot.current.setMood(latest.current);
        setState("ready");
      })
      .catch(() => {
        if (!gone) setState("flat");
      });
    return () => {
      gone = true;
      robot.current?.stop();
      robot.current = null;
    };
  }, [form, size]);

  useEffect(() => robot.current?.setMood(mood), [mood]);

  return (
    <span className={cn("cpr", state === "ready" && "ready", className)} style={{ width: size, height: form === "full" ? Math.round(size * 1.55) : size }} aria-hidden>
      <span ref={host} className="cpr-3d" />
      {state === "flat" ? <CopilotBot size={size} thinking={mood === "thinking"} className="bare" /> : null}
    </span>
  );
}
