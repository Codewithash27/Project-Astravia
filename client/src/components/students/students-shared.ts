import { getProfilePhotoSrc } from "@/lib/profile-photo";

export const AVATAR_PALETTE = ["rgb(var(--c-violet))", "rgb(var(--c-cyan))", "rgb(var(--c-accent))", "rgb(var(--c-rose))", "rgb(var(--c-amber))"] as const;

export function avatarColor(id: number) {
  return AVATAR_PALETTE[Math.abs(id) % AVATAR_PALETTE.length];
}

export function studentInitials(firstName?: string, lastName?: string) {
  return `${firstName?.charAt(0) || ""}${lastName?.charAt(0) || ""}`.toUpperCase() || "?";
}

export function studentSubline(username?: string, email?: string) {
  const handle = username?.trim();
  const mail = email?.trim();
  const parts: string[] = [];
  if (handle) {
    parts.push(handle.startsWith("@") ? handle : `@${handle}`);
  }
  if (mail && mail.toLowerCase() !== handle?.toLowerCase()) {
    parts.push(mail);
  }
  return parts.join(" · ");
}

export function statusDisplay(status?: string) {
  if (status === "inactive") return { label: "Inactive", dot: "rgb(var(--c-rose))" };
  if (status === "pending") return { label: "Pending", dot: "rgb(var(--c-amber))" };
  return { label: "Active", dot: "rgb(var(--c-green))" };
}

export function normalizeStudentStatus(status?: string) {
  if (status === "inactive" || status === "pending") return status;
  return "active";
}

export function photoSrc(profilePhoto?: string | null) {
  return getProfilePhotoSrc(profilePhoto);
}

export const dash = "—";
