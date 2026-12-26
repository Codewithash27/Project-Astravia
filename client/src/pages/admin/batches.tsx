import { useState, useEffect } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { batchFormSchema, type BatchFormValues } from "@/lib/form-schemas";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import EnrollStudentsDialog from "@/components/batches/enroll-students-dialog";
import { useClientPagination } from "@/hooks/use-client-pagination";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CreateFormDialog,
  CreateFormFooter,
  FormSection,
  createFormControlGlassClass,
  createFormLabelGlassClass,
  glassSelectContentClass,
} from "@/components/ui/create-form-dialog";

const BATCH_FORM_ID = "batch-form";

function parseBatchDate(value: string | Date | null | undefined): Date | undefined {
  if (!value) return undefined;
  const d = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? undefined : d;
}

interface User {
  id: number;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  tenantId: number;
}

interface Course {
  id: number;
  title: string;
  description: string;
  tenantId: number;
  createdBy: number;
  isEnrollmentRequired: boolean;
}

interface Batch {
  id: number;
  name: string;
  courseId: number;
  courseIds?: number[];
  studentCount?: number;
  batchCode: string;
  trainerId: number;
  startDate: string;
  endDate?: string | null;
  batchTime: string;
  tenantId: number;
  createdBy: number;
  description: string | null;
  maxStudents: number | null;
  isActive: boolean;
}

export default function BatchesPage() {
  const [openBatchDialog, setOpenBatchDialog] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [openEnrollDialog, setOpenEnrollDialog] = useState(false);
  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchToDelete, setBatchToDelete] = useState<Batch | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const isEditing = Boolean(editingBatch);

  const queryClient = useQueryClient();

  // Fetch batches
  const { data: batches, isLoading: isLoadingBatches } = useQuery<Batch[]>({
    queryKey: ['/api/batches'],
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Fetch courses for the dropdown
  const { data: courses, isLoading: isLoadingCourses } = useQuery<Course[]>({
    queryKey: ['/api/courses'],
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Fetch trainers (admins) for the dropdown
  const { data: users, isLoading: isLoadingUsers } = useQuery<User[]>({
    queryKey: ['/api/users'],
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Trainers are users with role 'admin'
  const trainers = users?.filter(user => user.role === 'admin' || user.role === 'superadmin') || [];
  
  // Students are users with role 'student'
  const students = users?.filter(user => user.role === 'student') || [];

  // Form for creating a new batch
  const form = useForm<BatchFormValues>({
    resolver: zodResolver(batchFormSchema),
    defaultValues: {
      name: "",
      batchCode: "",
      courseIds: [],
      batchTime: "09:00 AM",
      description: "",
      isActive: true,
    },
  });

  // Reset / prefill form when dialog opens or closes
  useEffect(() => {
    if (!openBatchDialog) {
      setEditingBatch(null);
      form.reset({
        name: "",
        batchCode: "",
        courseIds: [],
        batchTime: "09:00 AM",
        description: "",
        isActive: true,
      });
      return;
    }

    if (editingBatch) {
      const startDate = parseBatchDate(editingBatch.startDate) || new Date();
      const endDate = parseBatchDate(editingBatch.endDate) || startDate;
      const courseIds =
        editingBatch.courseIds && editingBatch.courseIds.length > 0
          ? editingBatch.courseIds
          : [editingBatch.courseId];

      form.reset({
        name: editingBatch.name,
        batchCode: editingBatch.batchCode,
        courseIds,
        trainerId: editingBatch.trainerId,
        startDate,
        endDate,
        batchTime: editingBatch.batchTime || "09:00 AM",
        description: editingBatch.description || "",
        isActive: editingBatch.isActive,
      });
    } else {
      form.reset({
        name: "",
        batchCode: "",
        courseIds: [],
        batchTime: "09:00 AM",
        description: "",
        isActive: true,
      });
    }
  }, [openBatchDialog, editingBatch, form]);

  // Mutation for creating a batch
  const createBatchMutation = useMutation({
    mutationFn: async (values: BatchFormValues) => {
      const formattedValues = {
        name: values.name,
        batchCode: values.batchCode,
        courseIds: values.courseIds,
        courseId: values.courseIds[0],
        trainerId: values.trainerId,
        startDate: format(values.startDate, "yyyy-MM-dd"),
        endDate: format(values.endDate, "yyyy-MM-dd"),
        batchTime: values.batchTime,
        description: values.description || null,
        isActive: values.isActive,
      };

      return await apiRequest("POST", "/api/batches", formattedValues);
    },
    onSuccess: () => {
      toast({
        title: "🎉 Batch created successfully",
        description: "The batch has been created successfully.",
      });
      setOpenBatchDialog(false);
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to create batch",
        description: error.message || "Please try again later.",
        variant: "destructive",
      });
    },
  });

  const updateBatchMutation = useMutation({
    mutationFn: async ({ id, values }: { id: number; values: BatchFormValues }) => {
      const formattedValues = {
        name: values.name,
        batchCode: values.batchCode,
        courseIds: values.courseIds,
        courseId: values.courseIds[0],
        trainerId: values.trainerId,
        startDate: format(values.startDate, "yyyy-MM-dd"),
        endDate: format(values.endDate, "yyyy-MM-dd"),
        batchTime: values.batchTime,
        description: values.description || null,
        isActive: values.isActive,
      };

      return await apiRequest("PUT", `/api/batches/${id}`, formattedValues);
    },
    onSuccess: () => {
      toast({
        title: "Batch updated",
        description: "The batch has been updated successfully.",
      });
      setOpenBatchDialog(false);
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to update batch",
        description: error.message || "Please try again later.",
        variant: "destructive",
      });
    },
  });

  const deleteBatchMutation = useMutation({
    mutationFn: async (batchId: number) => {
      await apiRequest("DELETE", `/api/batches/${batchId}`);
    },
    onSuccess: () => {
      toast({
        title: "Batch deleted",
        description: `${batchToDelete?.name || "Batch"} has been deleted.`,
      });
      setOpenDeleteDialog(false);
      setBatchToDelete(null);
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to delete batch",
        description: error.message || "Please try again later.",
        variant: "destructive",
      });
    },
  });

  // Handle form submission
  function onSubmit(values: BatchFormValues) {
    if (editingBatch) {
      updateBatchMutation.mutate({ id: editingBatch.id, values });
    } else {
      createBatchMutation.mutate(values);
    }
  }

  function openCreateBatch() {
    setEditingBatch(null);
    setOpenBatchDialog(true);
  }

  function handleEditBatch(batch: Batch) {
    setEditingBatch(batch);
    setOpenBatchDialog(true);
  }

  function handleDeleteBatch(batch: Batch) {
    setBatchToDelete(batch);
    setOpenDeleteDialog(true);
  }

  function confirmDeleteBatch() {
    if (batchToDelete?.id) {
      deleteBatchMutation.mutate(batchToDelete.id);
    }
  }

  const selectedBatch = batches?.find((b) => b.id === selectedBatchId);
  const selectedBatchCourseIds =
    selectedBatch?.courseIds && selectedBatch.courseIds.length > 0
      ? selectedBatch.courseIds
      : selectedBatch
        ? [selectedBatch.courseId]
        : [];
  const selectedBatchCourseTitles = selectedBatchCourseIds
    .map((id) => courses?.find((c) => c.id === id)?.title)
    .filter(Boolean)
    .join(", ");

  // Filter batches based on search term and filters
  const filteredBatches = batches?.filter((batch) => {
    const matchesSearch = 
      batch.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      batch.batchCode.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStatus = statusFilter === "all" || 
      (statusFilter === "active" && batch.isActive) ||
      (statusFilter === "inactive" && !batch.isActive);
    
    return matchesSearch && matchesStatus;
  }) || [];

  const {
    page,
    pageSize,
    total,
    pageItems,
    setPage,
    setPageSize,
  } = useClientPagination(filteredBatches, 10);

  const allBatches = batches || [];
  const activeCount = allBatches.filter((b) => b.isActive).length;
  const statusOptions: { id: string; label: string; count: number }[] = [
    { id: "all", label: "All", count: allBatches.length },
    { id: "active", label: "Active", count: activeCount },
    { id: "inactive", label: "Inactive", count: allBatches.length - activeCount },
  ];
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const glassControl = createFormControlGlassClass;
  const glassLabel = createFormLabelGlassClass;
  const glassHint = "text-xs text-[#a3a1b8]";

  return (
    <DashboardLayout>
      <div className="dsh res">
        <header className="res-head">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">Academics / Batches</span>
            </div>
            <h1 className="res-title">
              Batch directory
            </h1>
          </div>
          <div className="uex-tools">
            <label className="res-search">
              <Search strokeWidth={2} aria-hidden />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name or code..."
                aria-label="Search batches"
              />
            </label>
            <HeaderIconButton label="New batch" icon={<Plus strokeWidth={2.4} aria-hidden />} onClick={openCreateBatch} />
          </div>
        </header>

        <div className="res-tabs" role="group" aria-label="Filter batches by status">
          {statusOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={statusFilter === option.id}
              className={cn("res-pill", statusFilter === option.id && "on")}
              onClick={() => {
                setStatusFilter(option.id);
                setPage(1);
              }}
            >
              {option.label}
              <span className="res-count">{option.count}</span>
            </button>
          ))}
        </div>

        {isLoadingBatches ? (
          <div className="res-list">
            <DashSkeleton />
            <DashSkeleton />
          </div>
        ) : filteredBatches.length === 0 ? (
          <div className="lib-state res-state">
            <h2>
              No batches found
            </h2>
            <p className="lib-state-sub">
              {searchTerm || statusFilter !== "all"
                ? "No batches match your search or filter."
                : "Create your first batch to get started."}
            </p>
            {!searchTerm && statusFilter === "all" ? (
              <button type="button" className="dsh-btn lime" onClick={openCreateBatch}>
                <Plus size={16} strokeWidth={2.4} aria-hidden />
                Create batch
              </button>
            ) : null}
          </div>
        ) : (
          <article className="dsh-card bat-table">
            <div className="bat-row head" role="row">
              <span>Batch</span>
              <span>Courses</span>
              <span>Trainer</span>
              <span>Schedule</span>
              <span>Students</span>
              <span>Status</span>
              <span className="r">Actions</span>
            </div>
            {pageItems.map((batch, index) => {
              const courseIds =
                batch.courseIds && batch.courseIds.length > 0 ? batch.courseIds : [batch.courseId];
              const courseTitles = courseIds
                .map((id) => courses?.find((c) => c.id === id)?.title)
                .filter(Boolean) as string[];
              const trainer = trainers?.find((t) => t.id === batch.trainerId);
              const studentCount = batch.studentCount ?? 0;
              const initials = batch.name
                .split(/\s+/)
                .map((w) => w[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();

              return (
                <div key={batch.id} className="bat-row" role="row">
                  <Link href={`/admin/batches/${batch.id}`} className="bat-name">
                    <span className={cn("bat-avatar", `t${index % 4}`)}>{initials || "B"}</span>
                    <span>
                      <strong>{batch.name}</strong>
                      <small>{batch.batchCode}</small>
                    </span>
                  </Link>
                  <span className="bat-courses">
                    <b>{courseTitles[0] || "Unknown course"}</b>
                    {courseTitles.length > 1 ? <small>+{courseTitles.length - 1} more</small> : null}
                  </span>
                  <span className="bat-cell">
                    {trainer ? `${trainer.firstName} ${trainer.lastName}` : "Unknown trainer"}
                  </span>
                  <span className="bat-cell bat-sched">
                    <b>
                      <CalendarIcon size={13} aria-hidden />
                      {format(new Date(batch.startDate), "d MMM yyyy")}
                      {batch.endDate ? ` → ${format(new Date(batch.endDate), "d MMM")}` : ""}
                    </b>
                    <small>
                      <Clock size={12} aria-hidden />
                      {batch.batchTime}
                    </small>
                  </span>
                  <span className="bat-count">
                    <GraduationCap size={15} aria-hidden />
                    {studentCount}
                  </span>
                  <span>
                    <span className={cn("res-chip", batch.isActive ? "lime" : "muted")}>
                      {batch.isActive ? "Active" : "Inactive"}
                    </span>
                  </span>
                  <span className="bat-actions r">
                    <ActionTooltip label="View details" className="course-tip">
                      <Link href={`/admin/batches/${batch.id}`} className="bat-icon" aria-label="View details">
                        <Eye size={16} aria-hidden />
                      </Link>
                    </ActionTooltip>
                    <ActionTooltip label="Edit batch" className="course-tip">
                      <button type="button" className="bat-icon" aria-label="Edit batch" onClick={() => handleEditBatch(batch)}>
                        <Pencil size={16} aria-hidden />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Enroll students" className="course-tip">
                      <button
                        type="button"
                        className="bat-icon"
                        aria-label="Enroll students"
                        onClick={() => {
                          setSelectedBatchId(batch.id);
                          setOpenEnrollDialog(true);
                        }}
                      >
                        <UserPlus size={16} aria-hidden />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Delete batch" className="course-tip">
                      <button
                        type="button"
                        className="bat-icon danger"
                        aria-label="Delete batch"
                        onClick={() => handleDeleteBatch(batch)}
                      >
                        <Trash2 size={16} aria-hidden />
                      </button>
                    </ActionTooltip>
                  </span>
                </div>
              );
            })}
          </article>
        )}

        {!isLoadingBatches && pageCount > 1 ? (
          <nav className="uex-pager" aria-label="Pagination">
            <span>
              {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
            </span>
            <button type="button" className="dsh-btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={15} aria-hidden />
              Prev
            </button>
            <b>
              {page} / {pageCount}
            </b>
            <button
              type="button"
              className="dsh-btn ghost sm"
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              Next
              <ChevronRight size={15} aria-hidden />
            </button>
          </nav>
        ) : null}
      </div>

      <CreateFormDialog
        open={openBatchDialog}
        onOpenChange={setOpenBatchDialog}
        tone="glass"
        title={isEditing ? "Edit batch" : "Create batch"}
        description={
          isEditing
            ? "Update batch details, courses, schedule, and trainer."
            : "Students in a batch will be enrolled in all selected courses."
        }
        icon={<Users />}
        maxWidth="max-w-2xl"
        footer={
          <CreateFormFooter
            tone="glass"
            formId={BATCH_FORM_ID}
            onCancel={() => setOpenBatchDialog(false)}
            submitLabel={isEditing ? "Save changes" : "Create batch"}
            pendingLabel={isEditing ? "Saving..." : "Creating..."}
            isPending={createBatchMutation.isPending || updateBatchMutation.isPending}
          />
        }
      >
        <Form {...form}>
          <form id={BATCH_FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormSection tone="glass" title="Batch details" description="Name, code, courses, and description">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={glassLabel}>Batch name</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. Cloud Morning A" className={glassControl} {...field} />
                      </FormControl>
                      <FormDescription className={glassHint}>A descriptive name for the batch</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="batchCode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={glassLabel}>Batch code</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. CLD-01" className={glassControl} {...field} />
                      </FormControl>
                      <FormDescription className={glassHint}>A unique code for this batch</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="courseIds"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className={glassLabel}>Courses</FormLabel>
                      <FormDescription className={cn(glassHint, "mb-2")}>
                        Select one or more courses for this batch.
                      </FormDescription>
                      <div className="bat-pick">
                        {isLoadingCourses ? (
                          <p className="bat-pick-empty">Loading courses…</p>
                        ) : !courses?.length ? (
                          <p className="bat-pick-empty">No courses available</p>
                        ) : (
                          <ul>
                            {courses.map((course) => {
                              const checked = field.value?.includes(course.id);
                              return (
                                <li key={course.id}>
                                  <label className={cn(checked && "on")}>
                                    <Checkbox
                                      className="bat-check"
                                      checked={checked}
                                      onCheckedChange={(value) => {
                                        const next =
                                          value === true
                                            ? [...(field.value || []), course.id]
                                            : (field.value || []).filter((id) => id !== course.id);
                                        field.onChange(next);
                                      }}
                                    />
                                    <span className="bat-pick-title">{course.title}</span>
                                    {checked ? <span className="res-chip lime">Selected</span> : null}
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                      <p className={cn(glassHint, "mt-2")}>
                        {field.value?.length || 0} of {courses?.length || 0} selected
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className={glassLabel}>Description (optional)</FormLabel>
                      <FormControl>
                        <Input placeholder="Short note about this batch" className={glassControl} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </FormSection>

            <FormSection
              tone="glass"
              title="Schedule & trainer"
              description="When the batch runs and who leads it. Past start dates are allowed."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="trainerId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={glassLabel}>Trainer</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value?.toString()}>
                        <FormControl>
                          <SelectTrigger className={glassControl}>
                            <SelectValue placeholder="Select a trainer" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className={glassSelectContentClass}>
                          {isLoadingUsers ? (
                            <SelectItem value="loading" disabled>
                              Loading trainers...
                            </SelectItem>
                          ) : (
                            trainers.map((trainer) => (
                              <SelectItem key={trainer.id} value={trainer.id.toString()}>
                                {trainer.firstName} {trainer.lastName}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      <FormDescription className={glassHint}>Admin responsible for this batch</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="batchTime"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className={glassLabel}>Batch time</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., 09:00 AM" className={glassControl} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {(["startDate", "endDate"] as const).map((name) => (
                  <FormField
                    key={name}
                    control={form.control}
                    name={name}
                    render={({ field }) => (
                      <FormItem className="flex flex-col">
                        <FormLabel className={glassLabel}>{name === "startDate" ? "Start date" : "End date"}</FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <button
                                type="button"
                                className={cn(
                                  glassControl,
                                  "flex w-full items-center border px-3 text-left text-sm",
                                  !field.value && "text-[#a3a1b8]"
                                )}
                              >
                                {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                                <CalendarIcon className="ml-auto h-4 w-4 opacity-60" />
                              </button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="ced-pop bat-cal w-auto p-0" align="start">
                            <CalendarComponent
                              mode="single"
                              selected={field.value}
                              onSelect={field.onChange}
                              captionLayout="dropdown-buttons"
                              fromYear={2018}
                              toYear={new Date().getFullYear() + 8}
                              defaultMonth={field.value || (name === "endDate" ? form.getValues("startDate") : undefined)}
                              disabled={
                                name === "endDate"
                                  ? (date) => {
                                      const start = form.getValues("startDate");
                                      if (!start) return false;
                                      const startDay = new Date(start);
                                      startDay.setHours(0, 0, 0, 0);
                                      return date < startDay;
                                    }
                                  : undefined
                              }
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                        <FormDescription className={glassHint}>
                          {name === "startDate" ? "Past dates are allowed" : "Must be on or after start date"}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}

                <FormField
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <FormItem className="bat-toggle sm:col-span-2">
                      <FormControl>
                        <Checkbox className="bat-check" checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                      <div>
                        <FormLabel className={glassLabel}>Active batch</FormLabel>
                        <FormDescription className={glassHint}>Is this batch currently running?</FormDescription>
                      </div>
                    </FormItem>
                  )}
                />
              </div>
            </FormSection>
          </form>
        </Form>
      </CreateFormDialog>

      <EnrollStudentsDialog
        open={openEnrollDialog}
        onOpenChange={setOpenEnrollDialog}
        batchId={selectedBatchId}
        batchName={selectedBatch?.name}
        courseTitle={selectedBatchCourseTitles || undefined}
        students={students}
        tone="glass"
      />

      <Dialog open={openDeleteDialog} onOpenChange={setOpenDeleteDialog}>
        <DialogContent className="max-w-md gap-0 overflow-hidden rounded-[28px] border border-white/[0.09] bg-[#0f0f18] p-0 font-[Manrope,system-ui,sans-serif] text-[#F3F2FA] shadow-[0_28px_80px_rgba(0,0,0,0.55)] [&>button.absolute]:hidden">
          <div className="px-6 pb-2 pt-6">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF8FA6]/15 text-[#FF8FA6]">
              <Trash2 className="h-6 w-6" aria-hidden />
            </div>
            <DialogHeader className="space-y-2 text-center">
              <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                Delete batch
              </DialogTitle>
              <DialogDescription className="text-center text-sm text-[#A3A1B8]">
                {batchToDelete && `Remove "${batchToDelete.name}"? This cannot be undone.`}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex gap-2 rounded-2xl border border-[#FFB547]/30 bg-[#FFB547]/10 p-3 text-sm text-[#FFB547]">
              <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>Its students lose courses they got only from this batch. Courses they paid for or you assigned directly stay.</p>
            </div>
          </div>
          <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
            <button
              type="button"
              className="tex-btn ghost flex-1"
              onClick={() => setOpenDeleteDialog(false)}
              disabled={deleteBatchMutation.isPending}
            >
              Cancel
            </button>
            <button
              type="button"
              className="tex-btn rose flex-1"
              onClick={confirmDeleteBatch}
              disabled={deleteBatchMutation.isPending}
            >
              {deleteBatchMutation.isPending ? "Deleting..." : "Delete batch"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
