import { Link } from "wouter";
import { BookOpen, Eye, Mail, Phone, GraduationCap, Calendar, Trash2 } from "lucide-react";
import { StudentFace } from "@/components/students/student-face";
import { dash, statusDisplay, studentSubline } from "@/components/students/students-shared";
import { cn } from "@/lib/utils";

type StudentRecord = {
  id: number;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  mobileNumber?: string | null;
  educationLevel?: string | null;
  yearOfStudy?: string | null;
  dateOfBirth?: string | null;
  status?: string;
  profilePhoto?: string | null;
};

type EnrollmentRow = {
  courseId: number;
  progress?: number;
  course?: { title?: string; level?: string; duration?: number | string | null } | null;
};

type StudentProfilePanelProps = {
  student: StudentRecord | null;
  enrollments: EnrollmentRow[];
  batchLockedCourseIds: number[];
  isLoadingEnrollments: boolean;
  coursesById: Record<number, { title: string; level?: string; duration?: number | string | null }>;
  onAssign: () => void;
  onDelete: () => void;
  emptyList: boolean;
};

function InfoCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-[20px] bg-ui-field p-4">
      <div className="mb-3 flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-ui-violet/15 text-ui-violet">
        <Icon className="h-5 w-5" aria-hidden />
      </div>
      <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-ui-dim">{label}</p>
      <p className="mt-1 break-words text-sm font-bold text-ui-ink">{value}</p>
    </div>
  );
}

export function StudentProfilePanel({
  student,
  enrollments,
  batchLockedCourseIds,
  isLoadingEnrollments,
  coursesById,
  onAssign,
  onDelete,
  emptyList,
}: StudentProfilePanelProps) {
  if (emptyList) {
    return (
      <div className="flex min-h-[480px] items-center justify-center rounded-[34px] border border-ui-veil/[0.07] bg-ui-card p-8">
        <p className="font-[Fraunces,Georgia,serif] text-4xl text-ui-ink">No students found</p>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="flex min-h-[480px] items-center justify-center rounded-[34px] border border-ui-veil/[0.07] bg-ui-card p-8">
        <p className="text-sm font-semibold text-ui-dim">Select a student</p>
      </div>
    );
  }

  const status = statusDisplay(student.status);
  const locked = new Set(batchLockedCourseIds.map(Number));
  const batchCount = enrollments.filter((e) => locked.has(Number(e.courseId))).length;
  const sub = studentSubline(student.username, student.email);

  const educationParts = [student.educationLevel, student.yearOfStudy ? `Year ${student.yearOfStudy}` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="min-w-0 overflow-hidden rounded-[34px] border border-ui-veil/[0.07] bg-ui-card">
      <div
        className="relative h-32 shrink-0 overflow-hidden bg-ui-raised"
        style={{
          backgroundImage:
            "repeating-radial-gradient(circle at 50% 50%, rgb(var(--c-violet) / 0.35) 0 1px, transparent 1px 14px)",
        }}
      >
        <span className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-ui-page/90 px-3 py-1.5 text-[12px] font-extrabold uppercase tracking-wide text-ui-ink">
          <span className="h-2 w-2 rounded-full" style={{ background: status.dot }} aria-hidden />
          {status.label}
        </span>
        <span className="absolute right-4 top-4 rounded-full bg-ui-page/90 px-3 py-1.5 text-[12px] font-bold text-ui-dim">
          ID {student.id}
        </span>
      </div>

      <div className="px-[30px] pb-[30px]">
        <div className="-mt-[46px] mb-6">
          <StudentFace
            id={student.id}
            firstName={student.firstName}
            lastName={student.lastName}
            profilePhoto={student.profilePhoto}
            size="lg"
            className="border-[5px] border-ui-card"
          />
        </div>

        <div className="mb-6 flex flex-wrap gap-2 sm:justify-end">
          <button
            type="button"
            onClick={onAssign}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ui-accent px-4 text-sm font-extrabold text-ui-on hover:bg-ui-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent sm:w-auto sm:px-5"
          >
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden />
            Assign course
          </button>
          <Link
            href={`/admin/students/${student.id}`}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-ui-veil/[0.09] bg-ui-field px-4 text-sm font-extrabold text-ui-ink hover:bg-ui-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent sm:w-auto sm:px-5"
          >
            <Eye className="h-4 w-4 shrink-0" aria-hidden />
            View details
          </Link>
          <button
            type="button"
            aria-label="Delete student"
            onClick={onDelete}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ui-rose/15 text-ui-rose hover:bg-ui-rose/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-accent"
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>

        <div className="min-w-0 border-b border-ui-veil/[0.06] pb-6">
          <h2 className="break-words font-[Fraunces,Georgia,serif] text-[clamp(28px,4vw,40px)] font-medium leading-[1.1] tracking-[-0.03em] text-ui-ink">
            {student.firstName}{" "}
            {student.lastName}
          </h2>
          {sub ? <p className="mt-2 break-words text-sm font-semibold text-ui-dim">{sub}</p> : null}
        </div>

        <div className="mt-6 grid min-w-0 gap-3 sm:grid-cols-2">
          <InfoCard icon={Mail} label="Email" value={student.email || dash} />
          <InfoCard icon={Phone} label="Mobile" value={student.mobileNumber?.trim() || dash} />
          <InfoCard icon={GraduationCap} label="Education" value={educationParts || dash} />
          <InfoCard icon={Calendar} label="Date of birth" value={student.dateOfBirth?.trim() || dash} />
        </div>

        <div className="mt-8 min-w-0">
          <h3 className="font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.02em] text-ui-ink">
            Enrolled courses
          </h3>
          <p className="mt-1 text-sm font-semibold text-ui-dim">
            {enrollments.length} course{enrollments.length === 1 ? "" : "s"}
            {batchCount > 0 ? ` · ${batchCount} via batch` : ""}
          </p>

          <div className="mt-4 space-y-2">
            {isLoadingEnrollments ? (
              [0, 1, 2].map((i) => (
                <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-ui-field" />
              ))
            ) : enrollments.length === 0 ? (
              <div className="rounded-[20px] border border-dashed border-ui-veil/10 bg-ui-field px-4 py-10 text-center">
                <p className="text-sm font-bold text-ui-dim">No courses yet</p>
                <button
                  type="button"
                  onClick={onAssign}
                  className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-ui-accent px-5 text-sm font-extrabold text-ui-on hover:bg-ui-accent-hover"
                >
                  Assign course
                </button>
              </div>
            ) : (
              enrollments.map((row) => {
                const courseId = Number(row.courseId);
                const course = row.course || coursesById[courseId];
                const title = course?.title || `Course #${courseId}`;
                const level = course?.level;
                const duration = course?.duration;
                const subParts = [level, duration != null && duration !== "" ? `${duration} wks` : null]
                  .filter(Boolean)
                  .join(" · ");
                const progress = Math.min(100, Math.max(0, Math.round(Number(row.progress) || 0)));
                const viaBatch = locked.has(courseId);
                return (
                  <div
                    key={`${courseId}-${row.progress}`}
                    className="flex min-w-0 items-center gap-3 rounded-2xl border border-ui-veil/[0.06] bg-ui-field p-3"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ui-violet/15 text-ui-violet">
                      <BookOpen className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ui-ink">{title}</p>
                      {subParts ? (
                        <p className="truncate text-xs font-semibold capitalize text-ui-dim">{subParts}</p>
                      ) : null}
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ui-veil/10">
                          <div
                            className={cn("h-full rounded-full", progress >= 100 ? "bg-ui-green" : "bg-ui-accent")}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[12px] font-extrabold text-ui-dim">{progress}%</span>
                      </div>
                    </div>
                    {viaBatch ? (
                      <span className="shrink-0 rounded-full bg-ui-amber/15 px-2 py-1 text-[12px] font-extrabold uppercase tracking-wide text-ui-amber">
                        Via batch
                      </span>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
