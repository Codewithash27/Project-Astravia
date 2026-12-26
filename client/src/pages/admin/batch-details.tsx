import { useMemo, useState } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { differenceInCalendarDays, format } from "date-fns";
import { apiRequest } from "@/lib/queryClient";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { FactLine } from "@/components/dashboard/fact-line";
import { ModuleAccessDialog, moduleSummary, type CourseModule, type ModuleMode } from "@/components/courses/module-access-dialog";
import { BatchPlanDialog } from "@/components/courses/plan-picker";
import { planLabel, type CourseFeature, type SavedFeatures } from "@shared/plans";
import EnrollStudentsDialog from "@/components/batches/enroll-students-dialog";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  UserPlus,
  ArrowLeft,
  Layers,
  BookOpen,
  Clock,
  UserMinus,
  Search,
  BarChart3,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";

export default function BatchDetailsPage() {
  const [openEnrollDialog, setOpenEnrollDialog] = useState(false);
  const [tab, setTab] = useState<"students" | "performance">("students");
  const [studentSearch, setStudentSearch] = useState("");
  const [toRemove, setToRemove] = useState<{ enrollmentId: number; name: string } | null>(null);
  const { id } = useParams<{ id: string }>();
  const batchId = parseInt(id);
  const queryClient = useQueryClient();

  interface User {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
  }

  interface Course {
    id: number;
    title: string;
    description: string;
  }

  interface Batch {
    id: number;
    name: string;
    batchCode: string;
    courseId: number;
    courseIds?: number[];
    trainerId: number;
    startDate: string;
    endDate?: string | null;
    batchTime: string;
    description: string | null;
    maxStudents: number | null;
    features: SavedFeatures;
    isActive: boolean;
  }

  interface BatchEnrollment {
    id: number;
    batchId: number;
    userId: number;
    enrolledAt: string;
    enrolledBy: number;
    status: string;
  }

  const { data: batch, isLoading: isLoadingBatch } = useQuery<Batch>({
    queryKey: [`/api/batches/${batchId}`],
    enabled: !!batchId,
  });

  const { data: courses = [], isLoading: isLoadingCourses } = useQuery<Course[]>({
    queryKey: ["/api/courses"],
  });

  const { data: users, isLoading: isLoadingUsers } = useQuery<User[]>({
    queryKey: ["/api/users"],
  });

  const { data: enrollments = [], isLoading: isLoadingEnrollments } = useQuery<
    BatchEnrollment[]
  >({
    queryKey: [`/api/batches/${batchId}/enrollments`],
    enabled: !!batchId,
  });

  const { data: moduleRules = [] } = useQuery<
    { courseId: number; moduleIds: number[] | null; modules: CourseModule[] }[]
  >({
    queryKey: [`/api/admin/batches/${batchId}/modules`],
    enabled: !!batchId,
  });
  const [moduleCourseId, setModuleCourseId] = useState<number | null>(null);
  const moduleRule = moduleRules.find((r) => r.courseId === moduleCourseId);

  const moduleMutation = useMutation({
    mutationFn: async ({ courseId, mode, ids }: { courseId: number; mode: ModuleMode; ids: number[] }) =>
      apiRequest("PUT", `/api/admin/batches/${batchId}/modules`, { courseId, moduleIds: mode === "pick" ? ids : null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [`/api/admin/batches/${batchId}/modules`] });
      setModuleCourseId(null);
      toast({ title: "Module access saved", description: "It applies to everyone in this batch right away." });
    },
    onError: (error: Error) =>
      toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  const [planOpen, setPlanOpen] = useState(false);
  const planMutation = useMutation({
    mutationFn: async (features: CourseFeature[]) =>
      apiRequest("PUT", `/api/admin/batches/${batchId}/features`, { features }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [`/api/batches/${batchId}`] });
      setPlanOpen(false);
      toast({ title: "Batch plan saved", description: "It applies to everyone in this batch right away." });
    },
    onError: (error: Error) =>
      toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  const courseIds = useMemo(() => {
    if (!batch) return [];
    if (batch.courseIds && batch.courseIds.length > 0) return batch.courseIds;
    return batch.courseId ? [batch.courseId] : [];
  }, [batch]);

  const batchCourses = useMemo(
    () =>
      courseIds
        .map((cid) => courses.find((c) => c.id === cid))
        .filter(Boolean) as Course[],
    [courseIds, courses]
  );

  const trainer = users?.find((user) => user.id === batch?.trainerId);

  const enrolledUserIds = enrollments.map((enrollment) => enrollment.userId);
  const enrolledStudents =
    users?.filter(
      (user) => enrolledUserIds.includes(user.id) && user.role === "student"
    ) || [];

  const allStudents =
    users?.filter((user) => user.role === "student") || [];

  const removeStudentMutation = useMutation({
    mutationFn: async (enrollmentId: number) => {
      return await apiRequest("DELETE", `/api/batch-enrollments/${enrollmentId}`);
    },
    onSuccess: () => {
      toast({
        title: "Student removed",
        description: "Student has been removed from the batch successfully.",
      });
      queryClient.invalidateQueries({
        queryKey: [`/api/batches/${batchId}/enrollments`],
      });
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to remove student",
        description: error.message || "Please try again later.",
        variant: "destructive",
      });
    },
  });

  function confirmRemove() {
    if (!toRemove) return;
    removeStudentMutation.mutate(toRemove.enrollmentId, {
      onSettled: () => setToRemove(null),
    });
  }

  const isLoading = isLoadingBatch || isLoadingCourses || isLoadingUsers || isLoadingEnrollments;

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="dsh res">
          <div className="res-list">
            <DashSkeleton tall />
            <DashSkeleton />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!batch) {
    return (
      <DashboardLayout>
        <div className="dsh res">
          <div className="lib-state res-state">
            <h2>
              Batch not found
            </h2>
            <p className="lib-state-sub">It may have been deleted, or the link is wrong.</p>
            <Link href="/admin/batches" className="dsh-btn lime">
              <ArrowLeft size={16} aria-hidden />
              Back to batches
            </Link>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const courseTitlesLabel = batchCourses.map((c) => c.title).join(", ");
  const trainerName = trainer ? `${trainer.firstName} ${trainer.lastName}` : "Not assigned";
  const start = new Date(batch.startDate);
  const end = batch.endDate ? new Date(batch.endDate) : null;
  const today = new Date();
  const sinceStart = differenceInCalendarDays(today, start);
  const daysLeft = end ? differenceInCalendarDays(end, today) : null;

  const query = studentSearch.trim().toLowerCase();
  const visibleStudents = query
    ? enrolledStudents.filter((s) =>
        `${s.firstName} ${s.lastName} ${s.email} ${s.username}`.toLowerCase().includes(query)
      )
    : enrolledStudents;

  return (
    <DashboardLayout>
      <div className="dsh res bdt">
        <header className="res-head">
          <div className="bdt-headline">
            <div className="bdt-titlerow">
              <MobileMenuButton />
              <ActionTooltip label="Back to batches" side="bottom" className="course-tip">
                <Link href="/admin/batches" className="bdt-back" aria-label="Back to batches">
                  <ArrowLeft size={18} aria-hidden />
                </Link>
              </ActionTooltip>
              <h1 className="res-title bdt-title">{batch.name}</h1>
            </div>
            <div className="bdt-meta">
              <span className={cn("res-chip", batch.isActive ? "lime" : "muted")}>
                {batch.isActive ? "Active" : "Inactive"}
              </span>
              <span className="res-chip muted">{batch.batchCode}</span>
              <span>
                <UserRound size={14} aria-hidden />
                {trainerName}
              </span>
              <span>
                <Clock size={14} aria-hidden />
                {batch.batchTime}
              </span>
            </div>
            {batch.description ? <p className="bdt-lead">{batch.description}</p> : null}
          </div>
          <HeaderIconButton
            label="Enroll students"
            icon={<UserPlus strokeWidth={2.4} aria-hidden />}
            onClick={() => setOpenEnrollDialog(true)}
          />
        </header>

        <FactLine
          items={[
            [batch.maxStudents ? `${enrolledStudents.length} of ${batch.maxStudents}` : enrolledStudents.length, "students"],
            [batchCourses.length, batchCourses.length === 1 ? "course" : "courses"],
            sinceStart >= 0
              ? [`Day ${sinceStart + 1}`, `since ${format(start, "d MMM yyyy")}`]
              : [`${Math.abs(sinceStart)} days`, `until it starts on ${format(start, "d MMM yyyy")}`],
            end && daysLeft !== null
              ? daysLeft >= 0
                ? [`${daysLeft} days`, `left, ends ${format(end, "d MMM yyyy")}`]
                : ["Ended", format(end, "d MMM yyyy")]
              : null,
          ]}
        />

        <div className="bdt-grid one">
          <article className="dsh-card">
            <div className="bdt-card-head">
              <span className="k">Assigned courses</span>
              <span className="res-count">{batchCourses.length}</span>
              <button
                type="button"
                className={cn("mac-open bdt-plan", batch.features && "some")}
                aria-label={`Change batch plan, now ${planLabel(batch.features)}`}
                onClick={() => setPlanOpen(true)}
              >
                <SlidersHorizontal size={14} aria-hidden />
                Plan: {planLabel(batch.features)}
              </button>
            </div>
            <p className="bdt-note">
              Students in this batch get these courses automatically (locked in Assign Course).
            </p>
            {batchCourses.length === 0 ? (
              <p className="bdt-empty">No courses linked.</p>
            ) : (
              <ul className="bdt-courses">
                {batchCourses.map((course, index) => (
                  <li key={course.id}>
                    <span className={cn("bat-avatar", `t${index % 4}`)}>{index + 1}</span>
                    <div>
                      <strong>{course.title}</strong>
                      {course.description ? <small>{course.description}</small> : null}
                    </div>
                    {course.id === batch.courseId ? <span className="res-chip violet">Primary</span> : null}
                    {(() => {
                      const rule = moduleRules.find((r) => r.courseId === course.id);
                      if (!rule || rule.modules.length === 0) return null;
                      return (
                        <button
                          type="button"
                          className={cn("mac-open", rule.moduleIds && "some")}
                          aria-label={`Change modules for ${course.title}`}
                          onClick={() => setModuleCourseId(course.id)}
                        >
                          <Layers size={14} aria-hidden />
                          {moduleSummary(rule.moduleIds, rule.modules)}
                        </button>
                      );
                    })()}
                  </li>
                ))}
              </ul>
            )}
          </article>

        </div>

        <div className="bdt-bar">
          <div className="res-tabs" role="tablist" aria-label="Batch sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "students"}
              className={cn("res-pill", tab === "students" && "on")}
              onClick={() => setTab("students")}
            >
              Enrolled students
              <span className="res-count">{enrolledStudents.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "performance"}
              className={cn("res-pill", tab === "performance" && "on")}
              onClick={() => setTab("performance")}
            >
              Performance
            </button>
          </div>
          {tab === "students" && enrolledStudents.length > 0 ? (
            <label className="res-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search students..."
                aria-label="Search enrolled students"
              />
            </label>
          ) : null}
        </div>

        {tab === "students" ? (
          enrolledStudents.length === 0 ? (
            <div className="lib-state res-state">
              <h2>
                No students yet
              </h2>
              <p className="lib-state-sub">Enroll students to give them every course in this batch.</p>
              <button type="button" className="dsh-btn lime" onClick={() => setOpenEnrollDialog(true)}>
                <UserPlus size={16} aria-hidden />
                Enroll your first student
              </button>
            </div>
          ) : visibleStudents.length === 0 ? (
            <div className="lib-state res-state">
              <h2>
                No match
              </h2>
              <p className="lib-state-sub">No enrolled student matches "{studentSearch}".</p>
            </div>
          ) : (
            <article className="dsh-card bat-table">
              <div className="bdt-row head" role="row">
                <span>Student</span>
                <span>Email</span>
                <span>Enrolled on</span>
                <span>Status</span>
                <span className="r">Remove</span>
              </div>
              {visibleStudents.map((student, index) => {
                const enrollment = enrollments.find((e) => e.userId === student.id);
                const name = `${student.firstName} ${student.lastName}`;
                const initials = `${student.firstName?.[0] ?? ""}${student.lastName?.[0] ?? ""}`.toUpperCase();
                return (
                  <div key={student.id} className="bdt-row" role="row">
                    <Link href={`/admin/students/${student.id}`} className="bat-name">
                      <span className={cn("bat-avatar", `t${index % 4}`)}>{initials || "S"}</span>
                      <span>
                        <strong>{name}</strong>
                        <small>@{student.username}</small>
                      </span>
                    </Link>
                    <span className="bat-cell bdt-mail">{student.email}</span>
                    <span className="bat-cell bdt-date">
                      {enrollment?.enrolledAt ? format(new Date(enrollment.enrolledAt), "d MMM yyyy") : "Unknown"}
                    </span>
                    <span>
                      <span className={cn("res-chip", enrollment?.status === "active" ? "lime" : "muted")}>
                        {enrollment?.status || "Unknown"}
                      </span>
                    </span>
                    <span className="bat-actions r">
                      <ActionTooltip label="Remove from batch" className="course-tip">
                        <button
                          type="button"
                          className="bat-icon danger"
                          aria-label={`Remove ${name} from batch`}
                          disabled={!enrollment || removeStudentMutation.isPending}
                          onClick={() => enrollment && setToRemove({ enrollmentId: enrollment.id, name })}
                        >
                          <UserMinus size={16} aria-hidden />
                        </button>
                      </ActionTooltip>
                    </span>
                  </div>
                );
              })}
            </article>
          )
        ) : (
          <div className="lib-state res-state">
            <BarChart3 size={34} className="bdt-state-icon" aria-hidden />
            <h2>
              Performance coming soon
            </h2>
            <p className="lib-state-sub">
              Metrics will show here as students progress through the linked courses.
            </p>
          </div>
        )}

        <EnrollStudentsDialog
          open={openEnrollDialog}
          onOpenChange={setOpenEnrollDialog}
          batchId={batchId}
          batchName={batch.name}
          courseTitle={courseTitlesLabel || undefined}
          students={allStudents}
          tone="glass"
        />

        <BatchPlanDialog
          open={planOpen}
          onOpenChange={setPlanOpen}
          batchName={batch.name}
          saved={batch.features}
          saving={planMutation.isPending}
          onSave={(features) => planMutation.mutate(features)}
        />

        <ModuleAccessDialog
          open={!!moduleRule}
          onOpenChange={(open) => !open && setModuleCourseId(null)}
          courseTitle={courses.find((c) => c.id === moduleCourseId)?.title ?? ""}
          target={batch.name}
          modules={moduleRule?.modules ?? []}
          mode={moduleRule?.moduleIds ? "pick" : "all"}
          selected={moduleRule?.moduleIds ?? null}
          saving={moduleMutation.isPending}
          onSave={(mode, ids) => moduleCourseId && moduleMutation.mutate({ courseId: moduleCourseId, mode, ids })}
        />

        <Dialog open={!!toRemove} onOpenChange={(open) => !open && setToRemove(null)}>
          <DialogContent className="max-w-md gap-0 overflow-hidden rounded-[28px] border border-white/[0.09] bg-[#0f0f18] p-0 font-[Manrope,system-ui,sans-serif] text-[#F3F2FA] shadow-[0_28px_80px_rgba(0,0,0,0.55)] [&>button.absolute]:hidden">
            <div className="px-6 pb-2 pt-6">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF8FA6]/15 text-[#FF8FA6]">
                <UserMinus className="h-6 w-6" aria-hidden />
              </div>
              <DialogHeader className="space-y-2 text-center">
                <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                  Remove student
                </DialogTitle>
                <DialogDescription className="text-center text-sm text-[#A3A1B8]">
                  {toRemove && `Remove ${toRemove.name} from ${batch.name}?`}
                </DialogDescription>
              </DialogHeader>
              <div className="mt-4 flex gap-2 rounded-2xl border border-[#FFB547]/30 bg-[#FFB547]/10 p-3 text-sm text-[#FFB547]">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>The student loses courses they got only from this batch. Courses they paid for or you assigned directly stay.</p>
              </div>
            </div>
            <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
              <button
                type="button"
                className="tex-btn ghost flex-1"
                onClick={() => setToRemove(null)}
                disabled={removeStudentMutation.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tex-btn rose flex-1"
                onClick={confirmRemove}
                disabled={removeStudentMutation.isPending}
              >
                {removeStudentMutation.isPending ? "Removing..." : "Remove student"}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
