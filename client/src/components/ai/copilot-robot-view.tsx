import { useEffect, useRef, useState } from "react";
import bustUrl from "@/assets/copilot/astra.webp";
import headUrl from "@/assets/copilot/corner.webp";
import { cn } from "@/lib/utils";
import type { RobotForm, RobotMood, startRobot } from "./copilot-robot";

/** Astra in 3D, filling its box. three.js loads only when this is on screen; without WebGL a still picture stands in. */
export function CopilotRobot({ form, mood = "idle", className }: { form: RobotForm; mood?: RobotMood; className?: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const robot = useRef<Awaited<ReturnType<typeof startRobot>> | null>(null);
  const latest = useRef(mood);
  latest.current = mood;
  const [state, setState] = useState<"loading" | "ready" | "flat">("loading");

  useEffect(() => {
    let gone = false;
    import("./copilot-robot")
      .then(async ({ startRobot }) => {
        if (gone || !host.current) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const started = await startRobot(host.current, calm, form);
        if (gone) return started.stop();
        robot.current = started;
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
  }, [form]);

  useEffect(() => robot.current?.setMood(mood), [mood]);

  return (
    <span className={cn("cpr", state === "ready" && "ready", className)} aria-hidden>
      <span ref={host} className="cpr-3d" />
      {state === "flat" ? <img src={form === "head" ? headUrl : bustUrl} alt="" draggable={false} /> : null}
    </span>
  );
}
