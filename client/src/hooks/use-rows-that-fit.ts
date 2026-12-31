import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const ROW = 60;
const GAP = 3;
const PHONE = 8;

/**
 * How many rows fill the list from top to bottom on this screen, so a page never scrolls or ends halfway.
 * The rows share what is left over, so every table on one screen has rows of the same height.
 * On a phone the page itself scrolls and there are always 8.
 */
export function useRowsThatFit() {
  const scroll = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ rows: PHONE, height: 0 });
  useLayoutEffect(() => {
    const box = scroll.current;
    if (!box) return;
    const measure = () => {
      const phone = (box.closest(".hm")?.clientWidth ?? 0) <= 720;
      const room = box.clientHeight - (box.querySelector("thead")?.offsetHeight ?? 0) - 2 * GAP;
      const rows = phone ? PHONE : Math.max(4, Math.floor(room / (ROW + GAP)));
      const height = phone ? 0 : Math.max(ROW, Math.floor(room / rows) - GAP);
      setFit((was) => (was.rows === rows && was.height === height ? was : { rows, height }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return { scroll, rows: fit.rows, style: (fit.height ? { "--row": `${fit.height}px` } : undefined) as CSSProperties | undefined };
}
