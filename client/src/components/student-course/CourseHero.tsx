import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { CourseTabs } from "./CourseTabs";

type CourseHeroProps = {
  title: string;
  tab: string;
  onTab: (value: string) => void;
};

/** One bar: back, the course name and the three sections. */
export function CourseHero({ title, tab, onTab }: CourseHeroProps) {
  return (
    <header className="scp-head">
      <MobileMenuButton />
      <Link href="/student/my-courses" className="scp-back" aria-label="Back to My courses" title="Back to My courses">
        <ArrowLeft aria-hidden />
      </Link>
      <h1 title={title}>{title}</h1>
      <CourseTabs value={tab} onChange={onTab} />
    </header>
  );
}
