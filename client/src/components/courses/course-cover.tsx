import { BookOpen } from "lucide-react";
import dataAnalyst from "@/assets/covers/data-analyst.webp";
import fullStack from "@/assets/covers/full-stack.webp";
import genAi from "@/assets/covers/gen-ai.webp";
import systemDesign from "@/assets/covers/system-design.webp";
import { getCourseThumbnailSrc } from "@/lib/course-thumbnail";
import { cn } from "@/lib/utils";

/** Posters for the courses that came with the app, by the name of their cover, with the colour that goes with each. */
const POSTERS: Record<string, { src: string; tone: number }> = {
  "full-stack": { src: fullStack, tone: 0 },
  python: { src: dataAnalyst, tone: 2 },
  "gen-ai": { src: genAi, tone: 0 },
  cloud: { src: systemDesign, tone: 3 },
};
type Covered = { id: number; thumbnail: string | null };
const posterOf = (c: Covered) => POSTERS[/^courses\/([\w-]+)\.webp$/.exec(c.thumbnail ?? "")?.[1] ?? ""];
/** The colour of a course, the same on every page. */
export const courseTone = (c: Covered) => posterOf(c)?.tone ?? c.id % 4;

/** The poster of a course, else the picture its admin uploaded, else a plain colour. */
export function CourseCover({ course }: { course: Covered }) {
  const poster = posterOf(course);
  const src = poster?.src ?? getCourseThumbnailSrc(course.thumbnail);
  return (
    <span className={cn("co-a", `k${courseTone(course)}`)}>
      <BookOpen strokeWidth={1.6} aria-hidden />
      {src ? <img key={src} className={poster && "poster"} src={src} alt="" loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} /> : null}
    </span>
  );
}
