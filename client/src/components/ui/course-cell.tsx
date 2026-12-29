type CourseCellProps = {
  courses: { id: number; title: string; category?: string | null }[];
};

/** The courses of a student or a batch inside a table: the first by name, the others as a count. */
export function CourseCell({ courses }: CourseCellProps) {
  const [first, ...rest] = courses;
  if (!first) return <b className="dim">No course yet</b>;
  return (
    <span title={courses.map((course) => course.title).join(", ")}>
      <b>{first.title}</b>
      <small>{rest.length > 0 ? `and ${rest.length} more` : first.category}</small>
    </span>
  );
}
