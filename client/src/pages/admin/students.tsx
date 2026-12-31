import { useCallback, useState, useEffect, useRef } from "react";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { AssignCoursesDialog } from "@/components/students/assign-courses-dialog";
import { Card } from "@/components/dashboard/student-cards";
import { nameOf, StudentSide, StudentTable, type StudentRow } from "@/components/students/student-table";
import { useEscape } from "@/hooks/use-escape";
import { useOpenFirst } from "@/hooks/use-open-first";
import { wantsNew } from "@/lib/wants-new";
import { useLocation } from "wouter";

import { Input } from "@/components/ui/input";
import {
  Eye,
  EyeOff,
  Plus,
  Search,
  Trash2,
  UserPlus,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

const TABS: { label: string; has: (s: StudentRow) => boolean }[] = [
  { label: "All", has: () => true },
  { label: "Learning", has: (s) => s.courses.some((c) => c.progress < 100) },
  { label: "Finished", has: (s) => s.courses.length > 0 && s.courses.every((c) => c.progress >= 100) },
  { label: "No course", has: (s) => s.courses.length === 0 },
];
const STUDENTS_KEY = "/api/admin/students";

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
  const [tab, setTab] = useState(TABS[0]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [, navigate] = useLocation();
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [initialEnrolledIds, setInitialEnrolledIds] = useState<number[]>([]);
  const [batchLockedCourseIds, setBatchLockedCourseIds] = useState<number[]>([]);
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(wantsNew);
  const [showPassword, setShowPassword] = useState(false);
  const assignSelectionReady = useRef(false);
  const { toast } = useToast();

  const studentForm = useForm<CreateStudentFormValues>({
    resolver: zodResolver(createStudentSchema),
    defaultValues: studentFormDefaults,
  });
  
  const { data: students, isError, refetch } = useQuery<StudentRow[]>({ queryKey: [STUDENTS_KEY], staleTime: 0 });
  
  // Fetch courses for assign checkbox list
  const { data: courses = [] as any[] } = useQuery<any[]>({
    queryKey: ["/api/courses"],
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
      queryClient.invalidateQueries({ queryKey: [STUDENTS_KEY] });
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
      queryClient.invalidateQueries({ queryKey: [STUDENTS_KEY] });
      queryClient.invalidateQueries({ queryKey: ["/api/courses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/user"] });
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
      queryClient.invalidateQueries({ queryKey: [STUDENTS_KEY] });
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
  
  const q = searchTerm.trim().toLowerCase();
  const rows = (students ?? []).filter(
    (s) => tab.has(s) && [nameOf(s), s.email, s.username, s.mobile, ...s.courses.map((c) => c.title)].some((text) => text.toLowerCase().includes(q)),
  );
  const picked = rows.find((s) => s.id === pickedId);
  const home = useOpenFirst(students && rows, tab, setPickedId);
  const selectedStudent = students?.find((s) => s.id === selectedStudentId) ?? null;
  const studentLabel = selectedStudent ? nameOf(selectedStudent) : "this student";

  /** The details open beside the table; on a phone, where the table is a list, on the student's own page. */
  const pick = (s: StudentRow) => {
    if (!gridRef.current?.querySelector("th")?.offsetParent) return navigate(`/admin/students/${s.id}`);
    setPickedId(s === picked ? null : s.id);
  };
  const close = useCallback(() => {
    gridRef.current?.querySelector<HTMLElement>('tr.on button')?.focus({ preventScroll: true });
    setPickedId(null);
  }, []);
  useEscape(!!picked, close);

  // The menu already names the page, so the title only shows on a phone and the tabs stand with the list.
  const bar = (
    <header className="hm-top co-top tp-bar">
      <MobileMenuButton />
      <h1>Students</h1>
      {students?.length ? (
        <>
          <div className="tp-tabs" role="group" aria-label="Which students">
            {TABS.map((t) => (
              <button key={t.label} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>
                {t.label}<span>{students.filter(t.has).length}</span>
              </button>
            ))}
          </div>
          <label className="tp-find">
            <Search aria-hidden />
            <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search" aria-label="Search students" />
          </label>
        </>
      ) : null}
      <button type="button" className="ha-add" aria-label="Add a student" title="Add a student" onClick={openAddDialog}>
        <Plus strokeWidth={2.4} aria-hidden />
      </button>
    </header>
  );

  return (
    <DashboardLayout>
      <div className="hm barred roster" ref={home}>
        {isError && !students ? (
          <>
            {bar}
            <Card className="hm-note">
              <h2>The students did not load</h2>
              <p>Check your connection and try again.</p>
              <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
            </Card>
          </>
        ) : (
          <div className={cn("tp-grid", !picked && "alone")} ref={gridRef} aria-busy={!students}>
            <Card className={cn("tp-card", !students && "hm-wait")}>
              {bar}
              {students ? (
                <>
                  {rows.length ? (
                    <StudentTable key={`${tab.label}|${q}`} rows={rows} selected={picked} onPick={pick} onCourses={openAssignDialog} onDelete={openDeleteDialog} />
                  ) : (
                    <div className="tp-none">
                      <p>{q ? "No student matches this search." : students.length ? "No students here." : "No students yet."}</p>
                      {students.length ? null : <button type="button" className="hm-btn" onClick={openAddDialog}>Add the first one</button>}
                    </div>
                  )}
                </>
              ) : null}
            </Card>
            {picked ? <StudentSide student={picked} onClose={close} onCourses={() => openAssignDialog(picked)} onDelete={() => openDeleteDialog(picked)} /> : null}
          </div>
        )}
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
