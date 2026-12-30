import { Fragment } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type TablePagerProps = {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  /** What the rows are, for the count line: "students", "courses". */
  noun: string;
  onPage: (page: number) => void;
  /** Show the line also when there is only one page. */
  always?: boolean;
};

/** The last line of a table: which rows are on show, and the way to the others. Nothing when it all fits. */
export function TablePager({ page, pageCount, pageSize, total, noun, onPage, always }: TablePagerProps) {
  if (pageCount <= 1 && !always) return null;
  // The first, the last and the ones around this page.
  const numbers = Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) => n === 1 || n === pageCount || Math.abs(n - page) <= 1);
  return (
    <nav className="tp-pages dt-foot" aria-label="Pagination">
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} {noun}
      </span>
      <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden /></button>
      {numbers.map((n, i) => (
        <Fragment key={n}>
          {i && n - numbers[i - 1] > 1 ? <i aria-hidden>…</i> : null}
          <button type="button" aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}>{n}</button>
        </Fragment>
      ))}
      <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden /></button>
    </nav>
  );
}
