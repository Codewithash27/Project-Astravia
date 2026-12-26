import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/use-auth";

/*
 * The shop's cart: package links kept in this browser, one cart per student. Prices are never kept here;
 * POST /api/checkout/quote works them out, so an old cart can't show or charge an old price.
 */
const CHANGED = "cart-changed";
const listen = (update: () => void) => {
  window.addEventListener(CHANGED, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(CHANGED, update);
    window.removeEventListener("storage", update);
  };
};

export function useCart() {
  const { user } = useAuth();
  const key = `cart.${user?.id ?? 0}`;
  const saved = useSyncExternalStore(listen, () => localStorage.getItem(key) ?? "[]");
  const slugs = useMemo<string[]>(() => {
    try {
      const list = JSON.parse(saved);
      return Array.isArray(list) ? list.filter((s) => typeof s === "string") : [];
    } catch {
      return [];
    }
  }, [saved]);

  const save = useCallback(
    (next: string[]) => {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );

  return {
    slugs,
    has: (slug: string) => slugs.includes(slug),
    /** `insteadOf` leaves the cart: the other plan, or courses this bundle already has. */
    add: (slug: string, insteadOf: string[] = []) => save([...slugs.filter((s) => s !== slug && !insteadOf.includes(s)), slug]),
    remove: (slug: string) => save(slugs.filter((s) => s !== slug)),
    clear: useCallback(() => save([]), [save]),
  };
}
