import { useState, useEffect, useRef, useMemo } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { AssignCoursesDialog } from "@/components/students/assign-courses-dialog";
import { CourseCell } from "@/components/ui/course-cell";
import { FactLine } from "@/components/dashboard/fact-line";
import { TablePager } from "@/components/ui/table-pager";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { Link } from "wouter";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  Eye,
  EyeOff,
  Plus,
  Trash2,
  UserPlus,
  AlertTriangle,
  Loader2,
  BookOpen,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useClientPagination } from "@/hooks/use-client-pagination";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  CreateFormDialog,
  CreateFormFooter,
  FormSection,
  createFormControlGlassClass,
  createFormLabelGlassClass,
  glassSelectContentClass,
} from "@/components/ui/create-form-dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  createStudentSchema,
  type CreateStudentFormValues,
} from "@/lib/form-schemas";
import { cn } from "@/lib/utils";
import { ActionTooltip } from "@/components/ui/action-tooltip";

type ProgressTab = "all" | "learning" | "completed" | "none";

const STUDENT_TABS: { id: ProgressTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "learning", label: "Learning" },
  { id: "completed", label: "Completed" },
  { id: "none", label: "Not enrolled" },
];

const STUDENTS_PAGE_SIZE = 10;

const studentFormDefaults: CreateStudentFormValues = {
  firstName: "",
  lastName: "",
  email: "",
  mobileNumber: "",
  gender: "",
  dateOfBirth: "",
  educationLevel: "",
  schoolCollege: "",
  yearOfStudy: "",
  username: "",
  password: "",
};

export default function AdminStudents() {
  const [searchTerm, setSearchTerm] = useState("");
  const [progressTab, setProgressTab] = useState<ProgressTab>("all");
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [initialEnrolledIds, setInitialEnrolledIds] = useState<number[]>([]);
  const [batchLockedCourseIds, setBatchLockedCourseIds] = useState<number[]>([]);
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const assignSelectionReady = useRef(false);
  const { toast } = useToast();

  const studentForm = useForm<CreateStudentFormValues>({
    resolver: zodResolver(createStudentSchema),
    defaultValues: studentFormDefaults,
  });
  
  // Fetch students (users with role "student")
  const { data: allUsers = [], isLoading } = useQuery({
    queryKey: ["/api/users"],
  });
  
  // Fetch courses for assign checkbox list
  const { data: courses = [] as any[] } = useQuery<any[]>({
    queryKey: ["/api/courses"],
  });

  const courseIdsKey = courses.map((c) => c.id).join(",");

  const { data: enrollmentStatsByUser = {}, isSuccess: enrollmentStatsReady } = useQuery<
    Record<number, { courseIds: number[]; avgProgress: number }>
  >({
    queryKey: ["/api/enrollments/student-courses", courseIdsKey],
    enabled: courses.length > 0,
    queryFn: async () => {
      const acc: Record<number, { courseIds: number[]; progresses: number[] }> = {};
      await Promise.all(
        courses.map(async (course) => {
          try {
            const res = await apiRequest("GET", `/api/enrollments/course/${course.id}`);
            const list = await res.json();
            if (!Array.isArray(list)) return;
            for (const row of list) {
              const userId = Number(row.userId);
              if (!Number.isFinite(userId)) continue;
              if (!acc[userId]) acc[userId] = { courseIds: [], progresses: [] };
              acc[userId].courseIds.push(course.id);
              const p = Number(row.progress);
              if (Number.isFinite(p)) acc[userId].progresses.push(p);
            }
          } catch {
            /* ignore per-course */
          }
        })
      );
      return Object.fromEntries(
        Object.entries(acc).map(([id, v]) => [
          Number(id),
          {
            courseIds: v.courseIds,
            avgProgress: v.progresses.length
              ? Math.round(v.progresses.reduce((s, n) => s + n, 0) / v.progresses.length)
              : 0,
          },
        ])
      );
    },
  });

  const { data: studentEnrollments = [], isLoading: isLoadingEnrollments } = useQuery<any[]>({
    queryKey: ["/api/enrollments/user", selectedStudentId],
    queryFn: async () => {
      if (!selectedStudentId) return [];
      const res = await apiRequest("GET", `/api/enrollments/user/${selectedStudentId}`);
      return res.json();
    },
    enabled: !!selectedStudentId && isAssignDialogOpen,
  });

  const { data: batchLockedData, isLoading: isLoadingBatchLocks } = useQuery<{
    courseIds: number[];
    sources?: Record<number, string[]>;
  }>({
    queryKey: ["/api/enrollments/user", selectedStudentId, "batch-locked-courses"],
    queryFn: async () => {
      if (!selectedStudentId) return { courseIds: [] };
      const res = await apiRequest(
        "GET",
        `/api/enrollments/user/${selectedStudentId}/batch-locked-courses`
      );
      return res.json();
    },
    enabled: !!selectedStudentId && isAssignDialogOpen,
  });

  useEffect(() => {
    setBatchLockedCourseIds(
      (batchLockedData?.courseIds || []).map((id) => Number(id))
    );
  }, [batchLockedData]);

  const createStudentMutation = useMutation({
    mutationFn: async (payload: CreateStudentFormValues) => {
      const res = await apiRequest("POST", "/api/users", {
        ...payload,
        gender: payload.gender || undefined,
      });
      return res.json();
    },
    onSuccess: (user: any) => {
      toast({
        title: "Student added",
        description: `${user.firstName} ${user.lastName} has been created`,
      });
      setIsAddDialogOpen(false);
      studentForm.reset(studentFormDefaults);
      setShowPassword(false);
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to add student",
        description: error.message || "There was an error creating the student",
        variant: "destructive",
      });
    },
  });
  
  // Course assignment mutation (add + remove)
  const assignCourseMutation = useMutation({
    mutationFn: async ({
      userId,
      toAdd,
      toRemove,
    }: {
      userId: number;
      toAdd: number[];
      toRemove: number[];
    }) => {
      for (const courseId of toAdd) {
        await apiRequest("POST", "/api/enrollments/assign", { userId, courseId });
      }
      for (const courseId of toRemove) {
        await apiRequest("DELETE", "/api/enrollments/assign", { userId, courseId });
      }
    },
    onSuccess: (_data, vars) => {
      toast({
        title: "Enrollments updated",
        description: `${selectedStudent?.firstName} ${selectedStudent?.lastName}: ${vars.toAdd.length} added, ${vars.toRemove.length} removed`,
      });
      setIsAssignDialogOpen(false);
      setSelectedCourseIds([]);
      setInitialEnrolledIds([]);
      assignSelectionReady.current = false;
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/courses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/user"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/counts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/student-courses"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to update enrollments",
        description: error.message || "There was an error updating enrollments",
        variant: "destructive",
      });
    }
  });

  useEffect(() => {
    if (!isAssignDialogOpen) {
      assignSelectionReady.current = false;
      return;
    }
    if (isLoadingEnrollments || assignSelectionReady.current) return;
    const enrolledIds = studentEnrollments.map((e: any) => Number(e.courseId));
    const locked = (batchLockedData?.courseIds || []).map((id) => Number(id));
    const merged = Array.from(new Set([...enrolledIds, ...locked]));
    setInitialEnrolledIds(merged);
    setSelectedCourseIds(merged);
    assignSelectionReady.current = true;
  }, [
    isAssignDialogOpen,
    isLoadingEnrollments,
    isLoadingBatchLocks,
    studentEnrollments,
    batchLockedData,
  ]);

  // Delete student mutation
  const deleteStudentMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("DELETE", `/api/users/${userId}`);
    },
    onSuccess: () => {
      toast({
        title: "Student deleted",
        description: `${selectedStudent?.firstName} ${selectedStudent?.lastName} has been deleted successfully`,
      });
      setIsDeleteDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to delete student",
        description: error.message || "There was an error deleting the student",
        variant: "destructive",
      });
    }
  });
  
  const toggleCourse = (courseId: number, checked: boolean) => {
    if (!checked && batchLockedCourseIds.includes(courseId)) {
      const paid = batchLockedData?.sources?.[courseId]?.includes("package");
      toast({
        title: paid ? "Paid course" : "Course locked by batch",
        description: paid
          ? "The student paid for this course. Refund the order to remove it."
          : "This course comes from a batch. Remove the student from that batch first.",
        variant: "destructive",
      });
      return;
    }
    setSelectedCourseIds((prev) =>
      checked ? [...prev, courseId] : prev.filter((id) => id !== courseId)
    );
  };

  // Handle assigning courses to student
  const handleAssignCourse = () => {
    if (!selectedStudentId) return;
    const selected = selectedCourseIds.map(Number);
    const initial = initialEnrolledIds.map(Number);
    const locked = new Set(batchLockedCourseIds.map(Number));
    const toAdd = selected.filter((id) => !initial.includes(id));
    // Never attempt to remove batch-locked courses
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
    assignCourseMutation.mutate({
      userId: selectedStudentId,
      toAdd,
      toRemove,
    });
  };

  const handleDeleteStudent = () => {
    if (!selectedStudentId) return;
    deleteStudentMutation.mutate(selectedStudentId);
  };
  
  // Open assign course dialog
  const openAssignDialog = (student: { id: number }) => {
    setSelectedStudentId(student.id);
    setSelectedCourseIds([]);
    setInitialEnrolledIds([]);
    setBatchLockedCourseIds([]);
    assignSelectionReady.current = false;
    setIsAssignDialogOpen(true);
  };

  const openAddDialog = () => {
    studentForm.reset(studentFormDefaults);
    setShowPassword(false);
    setIsAddDialogOpen(true);
  };

  const handleCreateStudent = (values: CreateStudentFormValues) => {
    createStudentMutation.mutate(values);
  };

  const openDeleteDialog = (student: { id: number }) => {
    setSelectedStudentId(student.id);
    setIsDeleteDialogOpen(true);
  };
  
  // Filter only students — newest enrolled first (higher id = more recent)
  const students = (allUsers as any[])
    .filter((user) => user.role === "student")
    .sort((a, b) => b.id - a.id);
  
  const tabOf = (id: number): ProgressTab => {
    const stats = enrollmentStatsByUser[id];
    if (!stats) return "none";
    return stats.avgProgress >= 100 ? "completed" : "learning";
  };
  const countIn = (tab: ProgressTab) => students.filter((student: any) => tabOf(student.id) === tab).length;

  const filteredStudents = students.filter((student: any) => {
    const q = searchTerm.toLowerCase();
    if (progressTab !== "all" && tabOf(student.id) !== progressTab) return false;
    return (
      student.firstName.toLowerCase().includes(q) ||
      student.lastName.toLowerCase().includes(q) ||
      student.email.toLowerCase().includes(q) ||
      student.username.toLowerCase().includes(q)
    );
  });

  const selectedStudent = useMemo(
    () => students.find((s: any) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const {
    page,
    total,
    pageCount,
    pageItems,
    setPage,
  } = useClientPagination(filteredStudents, STUDENTS_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, progressTab, setPage]);

  const studentLabel = selectedStudent
    ? `${selectedStudent.firstName} ${selectedStudent.lastName}`
    : "this student";

  return (
    <DashboardLayout>
      <div className="dsh res">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">People / Students</span>
            </div>
            <h1 className="res-title">Students</h1>
          </div>
          <div className="uex-tools">
            <HeaderIconButton
              label="Add student"
              icon={<Plus strokeWidth={2.4} aria-hidden />}
              onClick={openAddDialog}
            />
          </div>
          <FactLine
            items={[
              [isLoading ? "—" : students.filter((student: any) => (student.status || "active") === "active").length, "active"],
              [enrollmentStatsReady ? countIn("learning") : "—", "learning now"],
              [enrollmentStatsReady ? countIn("completed") : "—", "finished their courses"],
            ]}
          />
        </header>

        <section className="dsh-card dt-card">
          <div className="cmt-card-head">
            <div className="crt-tabs" role="group" aria-label="Filter students by progress">
              {STUDENT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={progressTab === tab.id}
                  className={cn(progressTab === tab.id && "on")}
                  onClick={() => setProgressTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <label className="res-search crt-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search students..."
                aria-label="Search students"
              />
            </label>
          </div>
          {isLoading ? (
            <div className="res-list">
              <DashSkeleton />
              <DashSkeleton />
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="lib-state">
              <h2>No students found</h2>
              <p className="lib-state-sub">
                {searchTerm || progressTab !== "all" ? "No students match your search or filter." : "Add your first student to get started."}
              </p>
            </div>
          ) : (
            <table className="dt">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col" className="lo">Courses</th>
                  <th scope="col" className="mid">Progress</th>
                  <th scope="col" className="mid">Status</th>
                  <th scope="col" className="act"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((student: any) => {
                  const stats = enrollmentStatsByUser[student.id];
                  const fullName = `${student.firstName} ${student.lastName}`.trim();
                  const photo = getProfilePhotoSrc(student.profilePhoto);
                  const progress = Math.min(100, Math.max(0, Math.round(stats?.avgProgress ?? 0)));
                  const status = student.status || "active";
                  return (
                    <tr key={student.id}>
                      <td>
                        <Link href={`/admin/students/${student.id}`} className="bat-name">
                          <span className="bat-avatar">
                            {photo ? <img src={photo} alt="" /> : `${student.firstName?.[0] ?? ""}${student.lastName?.[0] ?? ""}`.toUpperCase()}
                          </span>
                          <span>
                            <strong>{fullName}</strong>
                            <small>
                              <span className="dt-mail">{student.email}</span>
                              {stats ? <span className="dt-sm">{progress}% done</span> : null}
                            </small>
                          </span>
                        </Link>
                      </td>
                      <td className="lo">
                        {enrollmentStatsReady ? (
                          <CourseCell courses={courses.filter((course) => stats?.courseIds.includes(course.id))} />
                        ) : null}
                      </td>
                      <td className="mid prog">
                        {stats ? (
                          <>
                            <b>{progress}% done</b>
                            <span className="rpt-track"><i style={{ width: `${progress}%` }} /></span>
                          </>
                        ) : (
                          <b className="dim">–</b>
                        )}
                      </td>
                      <td className="mid">
                        <span className={cn("res-chip", status === "active" ? "lime" : status === "pending" ? "amber" : "muted")}>{status}</span>
                      </td>
                      <td className="act">
                        <span>
                          <ActionTooltip label="View profile" className="course-tip">
                            <Link href={`/admin/students/${student.id}`} className="crt-icon" aria-label={`View profile for ${fullName}`}>
                              <Eye size={16} aria-hidden />
                            </Link>
                          </ActionTooltip>
                          <ActionTooltip label="Assign course" className="course-tip">
                            <button type="button" className="crt-icon" aria-label={`Assign course to ${fullName}`} onClick={() => openAssignDialog(student)}>
                              <BookOpen size={16} aria-hidden />
                            </button>
                          </ActionTooltip>
                          <ActionTooltip label="Delete student" className="course-tip">
                            <button type="button" className="crt-icon danger" aria-label={`Delete ${fullName}`} onClick={() => openDeleteDialog(student)}>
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
          {!isLoading ? (
            <TablePager page={page} pageCount={pageCount} pageSize={STUDENTS_PAGE_SIZE} total={total} noun={total === 1 ? "student" : "students"} onPage={setPage} />
          ) : null}
        </section>

        {/* TODO: <StudentProfileDrawer open={!!selectedStudentId} student={selectedStudent} /> */}
      </div>

      {/* Add Student Dialog */}
      <CreateFormDialog
        tone="glass"
        open={isAddDialogOpen}
        onOpenChange={(open) => {
          setIsAddDialogOpen(open);
          if (!open) {
            studentForm.reset(studentFormDefaults);
            setShowPassword(false);
          }
        }}
        title="Add student"
        description="Create a new student account for your organization."
        icon={<UserPlus className="h-7 w-7" />}
        maxWidth="max-w-2xl"
        footer={
          <CreateFormFooter
            tone="glass"
            formId="add-student-form"
            onCancel={() => setIsAddDialogOpen(false)}
            submitLabel="Create student"
            pendingLabel="Creating..."
            isPending={createStudentMutation.isPending}
          />
        }
      >
        <div className="pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0" aria-hidden="true">
          <input type="text" name="username" tabIndex={-1} autoComplete="username" />
          <input type="password" name="password" tabIndex={-1} autoComplete="current-password" />
        </div>

        <Form {...studentForm}>
          <form
            id="add-student-form"
            onSubmit={studentForm.handleSubmit(handleCreateStudent)}
            className="space-y-4"
          >
            <FormSection
              tone="glass"
              title="Personal details"
              description="Basic identity and contact information"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={studentForm.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>First Name *</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter first name"
                          className={createFormControlGlassClass}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Last Name *</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter last name"
                          className={createFormControlGlassClass}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className={createFormLabelGlassClass}>Email *</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="student@example.com"
                          className={createFormControlGlassClass}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="mobileNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Mobile *</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="10+ digit number"
                          className={createFormControlGlassClass}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="gender"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Gender</FormLabel>
                      <Select
                        value={field.value || undefined}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger className={createFormControlGlassClass}>
                            <SelectValue placeholder="Select gender" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className={glassSelectContentClass}>
                          <SelectItem value="male">Male</SelectItem>
                          <SelectItem value="female">Female</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="dateOfBirth"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className={createFormLabelGlassClass}>Date of Birth *</FormLabel>
                      <FormControl>
                        <Input type="date" className={cn(createFormControlGlassClass, "[color-scheme:var(--scheme)]")} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </FormSection>

            <FormSection
              tone="glass"
              title="Academic details"
              description="School and current study information"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={studentForm.control}
                  name="educationLevel"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Education Level *</FormLabel>
                      <Select
                        value={field.value || undefined}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger className={createFormControlGlassClass}>
                            <SelectValue placeholder="Select level" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className={glassSelectContentClass}>
                          <SelectItem value="high_school">High School</SelectItem>
                          <SelectItem value="diploma">Diploma</SelectItem>
                          <SelectItem value="undergraduate">Undergraduate</SelectItem>
                          <SelectItem value="graduate">Graduate</SelectItem>
                          <SelectItem value="postgraduate">Postgraduate</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="yearOfStudy"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Year of Study *</FormLabel>
                      <Select
                        value={field.value || undefined}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger className={createFormControlGlassClass}>
                            <SelectValue placeholder="Select year" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className={glassSelectContentClass}>
                          <SelectItem value="1">Year 1</SelectItem>
                          <SelectItem value="2">Year 2</SelectItem>
                          <SelectItem value="3">Year 3</SelectItem>
                          <SelectItem value="4">Year 4</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="schoolCollege"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className={createFormLabelGlassClass}>School / College *</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter school or college name"
                          className={createFormControlGlassClass}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </FormSection>

            <FormSection
              tone="glass"
              title="Login credentials"
              description="Account access for the student portal"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={studentForm.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Username *</FormLabel>
                      <FormControl>
                        <Input
                          name="student_username_new"
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder="Choose a username"
                          className={createFormControlGlassClass}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          ref={field.ref}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={studentForm.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={createFormLabelGlassClass}>Password *</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            name="student_password_new"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="Strong password required"
                            className={cn(createFormControlGlassClass, "pr-10")}
                            value={field.value}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                            ref={field.ref}
                          />
                          <button
                            type="button"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-ui-dim hover:text-ui-ink"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </FormSection>
          </form>
        </Form>
      </CreateFormDialog>

      <AssignCoursesDialog
        open={isAssignDialogOpen}
        onOpenChange={setIsAssignDialogOpen}
        studentLabel={studentLabel}
        courses={courses}
        selectedIds={selectedCourseIds}
        initialIds={initialEnrolledIds}
        lockedIds={batchLockedCourseIds}
        lockedSources={batchLockedData?.sources}
        isLoading={isLoadingEnrollments || isLoadingBatchLocks}
        isSaving={assignCourseMutation.isPending}
        onToggle={toggleCourse}
        onSave={handleAssignCourse}
      />

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-md gap-0 overflow-hidden rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden">
          <div className="px-6 pb-2 pt-6">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-ui-rose/15 text-ui-rose">
              <Trash2 className="h-6 w-6" aria-hidden />
            </div>
            <DialogHeader className="space-y-2 text-center">
              <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                Delete student
              </DialogTitle>
              <DialogDescription className="text-sm text-ui-dim">
                {selectedStudent
                  ? `Remove ${selectedStudent.firstName} ${selectedStudent.lastName}? This cannot be undone.`
                  : "Remove this student? This cannot be undone."}
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="mx-6 mb-4 rounded-[20px] border border-ui-amber/25 bg-ui-amber/10 p-4">
            <div className="flex gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ui-amber" aria-hidden />
              <ul className="list-inside list-disc space-y-1 text-sm font-semibold text-ui-amber">
                <li>Student profile and data</li>
                <li>All course enrollments</li>
                <li>Progress and exam results</li>
              </ul>
            </div>
          </div>
          <div className="flex gap-2 border-t border-ui-veil/[0.09] bg-ui-page px-6 py-4">
            <button
              type="button"
              onClick={() => setIsDeleteDialogOpen(false)}
              disabled={deleteStudentMutation.isPending}
              className="min-h-[44px] flex-1 rounded-full border border-ui-veil/[0.09] bg-ui-card text-sm font-extrabold text-ui-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ui-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteStudent}
              disabled={deleteStudentMutation.isPending}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-ui-rose text-sm font-extrabold text-ui-on hover:bg-ui-rose/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ui-accent disabled:opacity-50"
            >
              {deleteStudentMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden />
              )}
              {deleteStudentMutation.isPending ? "Deleting…" : "Delete student"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
