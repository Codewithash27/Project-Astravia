import { useState, useEffect, useRef, useMemo } from "react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import CourseEditor from "@/components/courses/course-editor";
import { PageHeader } from "@/components/courses/library/page-header";
import { FactLine } from "@/components/dashboard/fact-line";
import { TablePager } from "@/components/ui/table-pager";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { cn } from "@/lib/utils";
import { Link } from "wouter";
import { AssignStudentsDialog } from "@/components/courses/assign-students-dialog";
import { Button } from "@/components/ui/button";
import {
  Plus,
  Trash2,
  Users,
  Eye,
  Pencil,
  Search,
  UserPlus,
} from "lucide-react";
import { useClientPagination } from "@/hooks/use-client-pagination";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { getCourseThumbnailSrc } from "@/lib/course-thumbnail";

const COURSES_PAGE_SIZE = 10;

const COURSE_FILTERS: { id: string; label: string }[] = [
  { id: "all", label: "All" },
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

export default function AdminCourses() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [initialEnrolledIds, setInitialEnrolledIds] = useState<number[]>([]);
  const [batchLockedUserIds, setBatchLockedUserIds] = useState<number[]>([]);
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const assignSelectionReady = useRef(false);
  const { toast } = useToast();

  const { data: courses = [] as any[], isLoading: isLoadingCourses, isError: coursesError, refetch: refetchCourses } = useQuery<any[]>({
    queryKey: ["/api/courses"],
  });

  const { data: allUsers = [] } = useQuery<any[]>({
    queryKey: ["/api/users"],
  });

  const students = allUsers.filter((u) => u.role === "student");

  const courseIdsKey = courses.map((c) => c.id).join(",");

  type CourseRoster = {
    count: number;
    averageProgress: number | null;
  };

  const { data: courseRosters = {} } = useQuery<Record<number, CourseRoster>>({
    queryKey: ["/api/enrollments/counts", courseIdsKey],
    enabled: courses.length > 0,
    queryFn: async () => {
      const pairs = await Promise.all(
        courses.map(async (course) => {
          try {
            const res = await apiRequest("GET", `/api/enrollments/course/${course.id}`);
            const list = await res.json();
            if (!Array.isArray(list) || list.length === 0) {
              return [course.id, { count: 0, averageProgress: null }] as const;
            }
            const progresses = list
              .map((row: { progress?: number }) => Number(row.progress))
              .filter((value: number) => Number.isFinite(value));
            const averageProgress = progresses.length
              ? Math.round(progresses.reduce((sum: number, value: number) => sum + value, 0) / progresses.length)
              : null;
            return [course.id, { count: list.length, averageProgress }] as const;
          } catch {
            return [course.id, { count: 0, averageProgress: null }] as const;
          }
        })
      );
      return Object.fromEntries(pairs);
    },
  });

  const { data: courseEnrollments = [], isLoading: isLoadingEnrollments } = useQuery<any[]>({
    queryKey: ["/api/enrollments/course", selectedCourse?.id],
    queryFn: async () => {
      if (!selectedCourse?.id) return [];
      const res = await apiRequest("GET", `/api/enrollments/course/${selectedCourse.id}`);
      return res.json();
    },
    enabled: isAssignDialogOpen && !!selectedCourse?.id,
  });

  const { data: batchLockedUsersData, isLoading: isLoadingBatchLocks } = useQuery<{
    userIds: number[];
    sources?: Record<number, string[]>;
  }>({
    queryKey: [
      "/api/enrollments/course",
      selectedCourse?.id,
      "batch-locked-users",
    ],
    queryFn: async () => {
      if (!selectedCourse?.id) return { userIds: [] };
      const res = await apiRequest(
        "GET",
        `/api/enrollments/course/${selectedCourse.id}/batch-locked-users`
      );
      return res.json();
    },
    enabled: isAssignDialogOpen && !!selectedCourse?.id,
  });

  useEffect(() => {
    setBatchLockedUserIds(
      (batchLockedUsersData?.userIds || []).map((id) => Number(id))
    );
  }, [batchLockedUsersData]);

  const deleteMutation = useMutation({
    mutationFn: async (courseId: number) => {
      await apiRequest("DELETE", `/api/courses/${courseId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/courses"] });
      toast({
        title: "Course deleted",
        description: `${selectedCourse?.title} has been deleted`,
      });
      setIsDeleteDialogOpen(false);
    },
    onError: (error: any) => {
      toast({
        title: "Failed to delete course",
        description: error.message || "There was an error deleting the course",
        variant: "destructive",
      });
    },
  });

  const assignMutation = useMutation({
    mutationFn: async ({
      courseId,
      toAdd,
      toRemove,
    }: {
      courseId: number;
      toAdd: number[];
      toRemove: number[];
    }) => {
      for (const userId of toAdd) {
        await apiRequest("POST", "/api/enrollments/assign", { userId, courseId });
      }
      for (const userId of toRemove) {
        await apiRequest("DELETE", "/api/enrollments/assign", { userId, courseId });
      }
    },
    onSuccess: (_data, vars) => {
      toast({
        title: "Enrollments updated",
        description: `${selectedCourse?.title}: ${vars.toAdd.length} added, ${vars.toRemove.length} removed`,
      });
      setIsAssignDialogOpen(false);
      setSelectedStudentIds([]);
      setInitialEnrolledIds([]);
      assignSelectionReady.current = false;
      queryClient.invalidateQueries({ queryKey: ["/api/courses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/course"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/user"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/counts"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to update enrollments",
        description: error.message || "There was an error updating enrollments",
        variant: "destructive",
      });
    },
  });

  useEffect(() => {
    if (!isAssignDialogOpen) {
      assignSelectionReady.current = false;
      return;
    }
    if (isLoadingEnrollments || isLoadingBatchLocks || assignSelectionReady.current)
      return;
    const enrolledIds = courseEnrollments.map((e: any) => Number(e.userId));
    const locked = (batchLockedUsersData?.userIds || []).map((id) => Number(id));
    const merged = Array.from(new Set([...enrolledIds, ...locked]));
    setInitialEnrolledIds(merged);
    setSelectedStudentIds(merged);
    assignSelectionReady.current = true;
  }, [
    isAssignDialogOpen,
    isLoadingEnrollments,
    isLoadingBatchLocks,
    courseEnrollments,
    batchLockedUsersData,
  ]);

  const handleCreateCourse = () => {
    setSelectedCourse(null);
    setIsEditorOpen(true);
  };

  const handleEditCourse = async (course: any) => {
    if (!course?.id) {
      toast({
        title: "Error",
        description: "Invalid course data. Please try again.",
        variant: "destructive",
      });
      return;
    }

    try {
      const response = await apiRequest("GET", `/api/courses/${course.id}`);
      const fullCourseData = await response.json();
      setSelectedCourse(fullCourseData);
      setIsEditorOpen(true);
    } catch {
      toast({
        title: "Error",
        description: "Failed to fetch course details. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteCourse = (course: any) => {
    setSelectedCourse(course);
    setIsDeleteDialogOpen(true);
  };

  const openAssignDialog = (course: any) => {
    setSelectedCourse(course);
    setSelectedStudentIds([]);
    setInitialEnrolledIds([]);
    setBatchLockedUserIds([]);
    assignSelectionReady.current = false;
    setIsAssignDialogOpen(true);
  };

  const handleAssignStudent = () => {
    if (!selectedCourse?.id) return;
    const selected = selectedStudentIds.map(Number);
    const initial = initialEnrolledIds.map(Number);
    const locked = new Set(batchLockedUserIds.map(Number));
    const toAdd = selected.filter((id) => !initial.includes(id));
    const toRemove = initial.filter(
      (id) => !selected.includes(id) && !locked.has(id)
    );
    if (toAdd.length === 0 && toRemove.length === 0) {
      toast({
        title: "No changes",
        description: "Enrollment selection is unchanged.",
      });
      return;
    }
    assignMutation.mutate({
      courseId: selectedCourse.id,
      toAdd,
      toRemove,
    });
  };

  const getEnrollmentCount = (course: any) =>
    courseRosters[course.id]?.count ??
    course.enrollmentCount ??
    course.enrollments?.length ??
    0;

  const confirmDeleteCourse = () => {
    if (selectedCourse?.id) {
      deleteMutation.mutate(selectedCourse.id);
    }
  };

  const filteredCourses = useMemo(
    () =>
      courses.filter((course: any) => {
        const matchesSearch =
          (course.title?.toLowerCase() || "").includes(searchTerm.toLowerCase()) ||
          (course.description?.toLowerCase() || "").includes(searchTerm.toLowerCase());
        const matchesLevel = levelFilter === "all" || String(course.difficulty || "").toLowerCase() === levelFilter;
        return matchesSearch && matchesLevel;
      }),
    [courses, searchTerm, levelFilter]
  );

  const { page, total, pageCount, pageItems, setPage } = useClientPagination(
    filteredCourses,
    COURSES_PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [searchTerm, levelFilter, setPage]);

  const rosters = Object.values(courseRosters).filter((roster) => roster.count > 0 && roster.averageProgress != null);
  // the same figure as the dashboard: the average of the courses, each counted once
  const averageProgress = rosters.length
    ? Math.round(rosters.reduce((sum, roster) => sum + (roster.averageProgress ?? 0), 0) / rosters.length)
    : null;

  return (
    <DashboardLayout>
      <PageHeader onCreate={handleCreateCourse}>
        <FactLine
          items={[
            [isLoadingCourses ? "—" : courses.reduce((sum, course) => sum + getEnrollmentCount(course), 0), "enrollments"],
            [averageProgress == null ? "—" : `${averageProgress}%`, "average progress"],
          ]}
        />
      </PageHeader>

      <section className="dsh-card dt-card">
        <div className="cmt-card-head">
          <div className="crt-tabs" role="group" aria-label="Filter courses">
            {COURSE_FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={levelFilter === option.id}
                className={cn(levelFilter === option.id && "on")}
                onClick={() => setLevelFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <label className="res-search crt-search">
            <Search strokeWidth={2} aria-hidden />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search courses..."
              aria-label="Search courses"
            />
          </label>
        </div>
        {isLoadingCourses ? (
          <div className="res-list">
            <DashSkeleton />
            <DashSkeleton />
          </div>
        ) : coursesError ? (
          <div className="lib-state">
            <h2>Couldn&apos;t load courses</h2>
            <button type="button" className="lib-new" onClick={() => refetchCourses()}>
              Try again
            </button>
          </div>
        ) : courses.length === 0 ? (
          <div className="lib-state">
            <h2>No courses yet</h2>
            <button type="button" className="lib-new" onClick={handleCreateCourse}>
              <Plus strokeWidth={2.4} aria-hidden />
              New course
            </button>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="lib-state">
            <h2>No courses match</h2>
          </div>
        ) : (
          <table className="dt">
            <thead className="sr-only">
              <tr>
                <th scope="col">Course</th>
                <th scope="col" className="lo">Level and duration</th>
                <th scope="col" className="lo">Students</th>
                <th scope="col" className="mid">Avg. progress</th>
                <th scope="col" className="act"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((course: any) => {
                const href = `/admin/courses/${course.id}/progress`;
                const roster = courseRosters[course.id];
                const progress = roster && roster.count > 0 ? roster.averageProgress : null;
                const thumbnail = getCourseThumbnailSrc(course.thumbnail);
                return (
                  <tr key={course.id}>
                    <td>
                      <Link href={href} className="bat-name">
                        <span className="dt-thumb">
                          {thumbnail ? <img src={thumbnail} alt="" /> : String(course.title || "C").charAt(0).toUpperCase()}
                        </span>
                        <span>
                          <strong>{course.title}</strong>
                          <small>
                            {course.category}
                            {progress != null ? <span className="dt-sm">· {progress}%</span> : null}
                          </small>
                        </span>
                      </Link>
                    </td>
                    <td className="lo">
                      <b className="cap">{course.difficulty || "–"}</b>
                      <small>{course.duration ? `${course.duration} weeks` : "No duration"}</small>
                    </td>
                    <td className="lo">
                      <b>{getEnrollmentCount(course)}</b>
                      <small>{getEnrollmentCount(course) === 1 ? "student" : "students"}</small>
                    </td>
                    <td className="mid prog">
                      {progress != null ? (
                        <>
                          <b>{progress}% done</b>
                          <span className="rpt-track"><i style={{ width: `${progress}%` }} /></span>
                        </>
                      ) : (
                        <b className="dim">–</b>
                      )}
                    </td>
                    <td className="act">
                      <span>
                        <ActionTooltip label="View" className="course-tip">
                          <Link href={href} className="crt-icon" aria-label={`View ${course.title}`}>
                            <Eye size={16} aria-hidden />
                          </Link>
                        </ActionTooltip>
                        <ActionTooltip label="Edit" className="course-tip">
                          <button type="button" className="crt-icon" aria-label={`Edit ${course.title}`} onClick={() => handleEditCourse(course)}>
                            <Pencil size={16} aria-hidden />
                          </button>
                        </ActionTooltip>
                        <ActionTooltip label="Assign students" className="course-tip">
                          <button type="button" className="crt-icon" aria-label={`Assign students to ${course.title}`} onClick={() => openAssignDialog(course)}>
                            <UserPlus size={16} aria-hidden />
                          </button>
                        </ActionTooltip>
                        <ActionTooltip label="Delete" className="course-tip">
                          <button type="button" className="crt-icon danger" aria-label={`Delete ${course.title}`} onClick={() => handleDeleteCourse(course)}>
                            <Trash2 size={16} aria-hidden />
                          </button>
                        </ActionTooltip>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!isLoadingCourses && !coursesError ? (
          <TablePager page={page} pageCount={pageCount} pageSize={COURSES_PAGE_SIZE} total={total} noun={total === 1 ? "course" : "courses"} onPage={setPage} />
        ) : null}
      </section>

      <CourseEditor
        key={selectedCourse?.id || "new-course"}
        open={isEditorOpen}
        onOpenChange={setIsEditorOpen}
        course={selectedCourse}
      />

      <AssignStudentsDialog
        open={isAssignDialogOpen}
        onOpenChange={setIsAssignDialogOpen}
        courseTitle={selectedCourse?.title || ""}
        students={students}
        selectedIds={selectedStudentIds}
        initialIds={initialEnrolledIds}
        lockedIds={batchLockedUserIds}
        lockedSources={batchLockedUsersData?.sources}
        isLoading={isLoadingEnrollments || isLoadingBatchLocks}
        isSaving={assignMutation.isPending}
        onChange={setSelectedStudentIds}
        onSave={handleAssignStudent}
      />

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-ui-rose/15">
              <Trash2 className="h-6 w-6 text-ui-rose" />
            </div>
            <DialogTitle className="text-center text-lg">Delete Course</DialogTitle>
            <DialogDescription className="text-center text-[16px]">
              {selectedCourse &&
                `Are you sure you want to delete "${selectedCourse.title}"? This cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-ui-amber/30 bg-ui-amber/10 p-3 text-sm text-ui-amber">
            <div className="flex gap-2">
              <Users className="mt-0.5 h-4 w-4 shrink-0" />
              <p>Course content, enrollments, and progress data will be removed.</p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDeleteDialogOpen(false)}
              disabled={deleteMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDeleteCourse}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Course"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
