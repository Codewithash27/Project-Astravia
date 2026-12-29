import { ChevronLeft, ChevronRight } from "lucide-react";

type TablePagerProps = {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  /** What the rows are, for the count line: "students", "courses". */
  noun: string;
  onPage: (page: number) => void;
};

/** The last line of a table: which rows are on show, and the way to the others. Nothing when it all fits. */
export function TablePager({ page, pageCount, pageSize, total, noun, onPage }: TablePagerProps) {
  if (pageCount <= 1) return null;
  return (
    <nav className="uex-pager dt-foot" aria-label="Pagination">
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} {noun}
      </span>
      <button type="button" className="dsh-btn ghost sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={15} aria-hidden />
        Prev
      </button>
      <b>
        {page} / {pageCount}
      </b>
      <button type="button" className="dsh-btn ghost sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
        Next
        <ChevronRight size={15} aria-hidden />
      </button>
    </nav>
  );
}
