import { useEffect, useRef } from "react";
import deskUrl from "@/assets/login/desk.webp";
import libraryUrl from "@/assets/login/library.webp";

/**
 * The library behind the sign-in page, rendered in 3D as two layers: the bookcase, and the desk in front of it.
 * They move by different amounts with the pointer, so the room has real depth.
 */
export default function StudyRoom() {
  const room = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const look = (event: PointerEvent) => {
      room.current?.style.setProperty("--x", String((event.clientX / window.innerWidth) * 2 - 1));
      room.current?.style.setProperty("--y", String((event.clientY / window.innerHeight) * 2 - 1));
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, []);

  return (
    <div ref={room} className="kvl-room" aria-hidden>
      <img className="far" src={libraryUrl} alt="" draggable={false} />
      <img className="near" src={deskUrl} alt="" draggable={false} />
    </div>
  );
}
