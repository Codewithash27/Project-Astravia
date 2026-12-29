import { useLayoutEffect, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** Whether there is room for a list and the open item side by side. Null until it has been measured. */
export function useWide(min = 760) {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setWide(el.clientWidth >= min);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el, min]);
  return { ref, wide };
}

type DeskProps = {
  size: ReturnType<typeof useWide>;
  /** Filters above the list. */
  tools?: ReactNode;
  list: ReactNode;
  /** The open item. On a small screen it covers the list, with a way back. */
  detail: ReactNode;
  open: boolean;
  onBack: () => void;
  back: string;
};

/** A list on the left and the open item on the right, like a mail app. */
export function Desk({ size, tools, list, detail, open, onBack, back }: DeskProps) {
  const { ref, wide } = size;
  return (
    <div ref={ref} className={cn("desk", wide && "wide")}>
      {wide || !open ? (
        <div className="desk-side">
          {tools ? <div className="desk-tools">{tools}</div> : null}
          <div className="desk-list">{list}</div>
        </div>
      ) : null}
      {wide || open ? (
        <div className="desk-open">
          {!wide ? (
            <button type="button" className="frm-back" onClick={onBack}>
              <ArrowLeft size={17} aria-hidden /> {back}
            </button>
          ) : null}
          {detail}
        </div>
      ) : null}
    </div>
  );
}
