import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";

export const UNREAD_KEY = "/api/notifications/unread";

/** How many notifications a student has not seen. Asks again every minute while the tab is open. */
export function useUnread(): number {
  const { user } = useAuth();
  const { data } = useQuery<{ count: number }>({
    queryKey: [UNREAD_KEY],
    enabled: user?.role === "student",
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  return user?.role === "student" ? data?.count ?? 0 : 0;
}
