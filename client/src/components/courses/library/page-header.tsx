import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { Menu, Plus, Search } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSidebar } from "@/hooks/use-sidebar";

type PageHeaderProps = {
  search: string;
  onSearch: (value: string) => void;
  variant?: "admin" | "student";
  onCreate?: () => void;
};

export function PageHeader({
  search,
  onSearch,
  variant = "admin",
  onCreate,
}: PageHeaderProps) {
  const isMobile = useIsMobile();
  const { setMobileOpen } = useSidebar();
  const student = variant === "student";

  return (
    <div className="lib-head">
      <div>
        <div className="lib-crumb">
          {isMobile && (
            <button
              type="button"
              className="rail-icon-btn"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu strokeWidth={2} />
            </button>
          )}
          <span className="k">{student ? "Learning / My courses" : "Academics / Courses"}</span>
        </div>
        <h1 className="lib-title">
          {student ? (
            <>
              My courses
            </>
          ) : (
            <>
              Course library
            </>
          )}
        </h1>
      </div>
      <div className="lib-tools">
        <label className="lib-search">
          <Search strokeWidth={2} aria-hidden />
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={student ? "Search your courses..." : "Search courses..."}
            aria-label={student ? "Search your courses" : "Search courses"}
          />
        </label>
        {!student && onCreate ? (
          <HeaderIconButton label="New course" icon={<Plus strokeWidth={2.4} aria-hidden />} onClick={onCreate} />
        ) : null}
      </div>
    </div>
  );
}
