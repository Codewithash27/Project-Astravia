import { useCallback, useState, useEffect, useRef } from "react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import CourseEditor from "@/components/courses/course-editor";
import { CourseSide, CourseTile, type CourseRow } from "@/components/courses/course-shelf";
import { Card } from "@/components/dashboard/student-cards";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { useEscape } from "@/hooks/use-escape";
import { useOpenFirst } from "@/hooks/use-open-first";
import { cn } from "@/lib/utils";
import { wantsNew } from "@/lib/wants-new";
import { AssignStudentsDialog } from "@/components/courses/assign-students-dialog";
import { Button } from "@/components/ui/button";
import { Plus, Search, Trash2, Users } from "lucide-react";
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

const LEVELS = ["All", "Beginner", "Intermediate", "Advanced"];

export default function AdminCourses() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isEditorOpen, setIsEditorOpen] = useState(wantsNew);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [initialEnrolledIds, setInitialEnrolledIds] = useState<number[]>([]);
  const [batchLockedUserIds, setBatchLockedUserIds] = useState<number[]>([]);
  const [level, setLevel] = useState(LEVELS[0]);
  const [openId, setOpenId] = useState<number | null>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const assignSelectionReady = useRef(false);
  const { toast } = useToast();

  // Under the "/api/courses" key, so everything that refreshes the courses refreshes this too.
  const { data: courses, isError, refetch } = useQuery<CourseRow[]>({
    queryKey: ["/api/courses", "admin"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/courses")).json(),
    staleTime: 0,
  });

  const { data: allUsers = [] } = useQuery<any[]>({
    queryKey: ["/api/users"],
  });

  const students = allUsers.filter((u) => u.role === "student");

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

  const confirmDeleteCourse = () => {
    if (selectedCourse?.id) {
      deleteMutation.mutate(selectedCourse.id);
    }
  };

  const q = searchTerm.trim().toLowerCase();
  const inLevel = (c: CourseRow, l: string) => l === "All" || c.difficulty.toLowerCase() === l.toLowerCase();
  const rows = (courses ?? []).filter((c) => inLevel(c, level) && `${c.title} ${c.category}`.toLowerCase().includes(q));
  const open = rows.find((c) => c.id === openId);
  const home = useOpenFirst(courses && rows, level, setOpenId);

  const pick = (c: CourseRow) => setOpenId(c.id === openId ? null : c.id);
  const close = useCallback(() => setOpenId(null), []);
  useEscape(!!open, close);
  // Opening moves the cards, and on a phone it replaces them: keep the one that was pressed in sight.
  const lastOpen = useRef<number | null>(null);
  useEffect(() => {
    const id = open?.id ?? lastOpen.current;
    lastOpen.current = open?.id ?? null;
    if (id === null) return;
    const card = shelfRef.current?.querySelector<HTMLElement>(`[data-course="${id}"]`);
    if (card?.offsetParent) card.scrollIntoView({ block: "nearest" });
    else shelfRef.current?.closest("main")?.scrollTo(0, 0);
  }, [open?.id]);

  // The menu already names the page, so the title only shows on a phone and the tabs stand with the list.
  const bar = (
    <header className="hm-top co-top tp-bar">
      <MobileMenuButton />
      <h1>Courses</h1>
      {courses?.length ? (
        <>
          <div className="tp-tabs" role="group" aria-label="Which courses">
            {LEVELS.map((l) => (
              <button key={l} type="button" aria-pressed={l === level} onClick={() => setLevel(l)}>
                {l}<span>{courses.filter((c) => inLevel(c, l)).length}</span>
              </button>
            ))}
          </div>
          <label className="tp-find">
            <Search aria-hidden />
            <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search" aria-label="Search courses" />
          </label>
        </>
      ) : null}
      <button type="button" className="ha-add" aria-label="Add a course" title="Add a course" onClick={handleCreateCourse}>
        <Plus strokeWidth={2.4} aria-hidden />
      </button>
    </header>
  );

  return (
    <DashboardLayout>
      <div className="hm barred" ref={home}>
        {isError && !courses ? (
          <>
            {bar}
            <Card className="hm-note">
              <h2>The courses did not load</h2>
              <p>Check your connection and try again.</p>
              <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
            </Card>
          </>
        ) : (
          <div className={cn("co", open && "open")} ref={shelfRef} aria-busy={!courses}>
            <Card className="tp-card co-panel">
              {bar}
              <div className="co-list">
                {!courses ? (
                  <div className="co-grid">{Array.from({ length: 4 }, (_, i) => <div key={i} className="hm-card hm-wait" />)}</div>
                ) : rows.length ? (
                  <div className="co-grid">
                    {rows.map((c) => <CourseTile key={c.id} course={c} open={c === open} onPick={() => pick(c)} />)}
                  </div>
                ) : (
                  <Card className="co-none">
                    <p>{q ? "No course matches this search." : courses.length ? "No courses here." : "No courses yet."}</p>
                    {courses.length ? null : <button type="button" className="hm-btn" onClick={handleCreateCourse}>Add the first one</button>}
                  </Card>
                )}
              </div>
            </Card>
            {open ? (
              <CourseSide
                course={open}
                onClose={close}
                onEdit={() => handleEditCourse(open)}
                onStudents={() => openAssignDialog(open)}
                onDelete={() => handleDeleteCourse(open)}
              />
            ) : null}
          </div>
        )}
      </div>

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
