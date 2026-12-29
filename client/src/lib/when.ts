const time = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** "Today, 4:10 pm", "Yesterday, 9:00 am", "12 Dec, 9:00 am" (with the year once it is not this one). */
export function when(value: string): string {
  const d = new Date(value);
  const now = new Date();
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return `Today, ${time(d)}`;
  if (days === 1) return `Yesterday, ${time(d)}`;
  const year = d.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year })}, ${time(d)}`;
}
