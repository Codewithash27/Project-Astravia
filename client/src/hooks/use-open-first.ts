import { useLayoutEffect, useRef } from "react";

/** Up to this width the side box covers the list or opens as its own page: the "home (max-width: 720px)" rules in index.css. */
const BOX_BESIDE_LIST = 720;

/**
 * List pages with a side box: the first row is open when the page loads and on each tab, and stays closed once closed.
 * On a phone it starts closed. Put the returned ref on the page's `.hm`.
 */
export function useOpenFirst(rows: { id: number }[] | undefined, tab: unknown, open: (id: number | null) => void) {
  const home = useRef<HTMLDivElement>(null);
  const shown = useRef<{ tab: unknown } | null>(null);
  useLayoutEffect(() => {
    if (!rows || shown.current?.tab === tab) return;
    shown.current = { tab };
    open(rows.length && home.current!.clientWidth > BOX_BESIDE_LIST ? rows[0].id : null);
  }, [rows, tab, open]);
  return home;
}
