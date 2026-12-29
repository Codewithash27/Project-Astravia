import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";

/** Round photo, or initials when there is none. Teachers get their own colour. */
export function Person({ name, photo, teacher }: { name: string; photo?: string | null; teacher?: boolean }) {
  const src = getProfilePhotoSrc(photo);
  const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={cn("person", teacher && "teacher")} aria-hidden>
      {src ? <img src={src} alt="" /> : initials}
    </span>
  );
}
