import { useState, useCallback, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { batchFormSchema, type BatchFormValues } from "@/lib/form-schemas";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Card } from "@/components/dashboard/student-cards";
import { BatchSide, BatchTable, byTime, type BatchRow } from "@/components/batches/batch-list";
import EnrollStudentsDialog from "@/components/batches/enroll-students-dialog";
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
import { cn } from "@/lib/utils";
import { useEscape } from "@/hooks/use-escape";
import { useOpenFirst } from "@/hooks/use-open-first";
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

const TABS: [string, (b: BatchRow) => boolean][] = [
  ["All", () => true],
  ["Active", (b) => b.isActive],
  ["Inactive", (b) => !b.isActive],
];

export default function BatchesPage() {
  const [openBatchDialog, setOpenBatchDialog] = useState(false);
  const [editingBatch, setEditingBatch] = useState<BatchRow | null>(null);
  const [openEnrollDialog, setOpenEnrollDialog] = useState(false);
  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [batchToDelete, setBatchToDelete] = useState<BatchRow | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [tab, setTab] = useState(TABS[0]);
  const [openId, setOpenId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isEditing = Boolean(editingBatch);

  const queryClient = useQueryClient();

  // Under the "/api/batches" key, so everything that refreshes the batches refreshes this too. Students, courses and
  // progress also change on other pages, so it is read again each time the page opens.
  const { data: batches, isError, refetch } = useQuery<BatchRow[]>({
    queryKey: ["/api/batches", "admin"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/batches")).json(),
    staleTime: 0,
  });

  // Courses and trainers for the form
  const { data: courses, isLoading: isLoadingCourses } = useQuery<Course[]>({ queryKey: ["/api/courses"] });
  const { data: users, isLoading: isLoadingUsers } = useQuery<User[]>({ queryKey: ["/api/users"] });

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

      form.reset({
        name: editingBatch.name,
        batchCode: editingBatch.batchCode,
        courseIds: editingBatch.courseIds,
        trainerId: editingBatch.trainerId,
        startDate,
        endDate: parseBatchDate(editingBatch.endDate),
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
        endDate: values.endDate ? format(values.endDate, "yyyy-MM-dd") : null,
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
        endDate: values.endDate ? format(values.endDate, "yyyy-MM-dd") : null,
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

  function handleEditBatch(batch: BatchRow) {
    setEditingBatch(batch);
    setOpenBatchDialog(true);
  }

  function handleDeleteBatch(batch: BatchRow) {
    setBatchToDelete(batch);
    setOpenDeleteDialog(true);
  }

  function confirmDeleteBatch() {
    if (batchToDelete?.id) {
      deleteBatchMutation.mutate(batchToDelete.id);
    }
  }

  const selectedBatch = batches?.find((b) => b.id === selectedBatchId);

  const q = searchTerm.trim().toLowerCase();
  const rows = (batches ?? [])
    .filter((b) => tab[1](b) && [b.name, b.batchCode, b.teacher, ...b.courses.map((c) => c.title)].join(" ").toLowerCase().includes(q))
    .sort(byTime);
  const open = rows.find((b) => b.id === openId);
  const home = useOpenFirst(batches && rows, tab, setOpenId);

  function pick(batch: BatchRow) {
    setOpenId(batch === open ? null : batch.id);
  }
  const close = useCallback(() => {
    listRef.current?.querySelector<HTMLElement>('tr.on button')?.focus({ preventScroll: true });
    setOpenId(null);
  }, []);
  useEscape(!!open, close);

  const glassControl = createFormControlGlassClass;
  const glassLabel = createFormLabelGlassClass;
  const glassHint = "text-xs text-ui-dim";

  // The menu already names the page, so the title only shows on a phone and the tabs stand with the list.
  const bar = (
    <header className="hm-top co-top tp-bar">
      <MobileMenuButton />
      <h1>Batches</h1>
      {batches?.length ? (
        <>
          <div className="tp-tabs" role="group" aria-label="Which batches">
            {TABS.map((t) => (
              <button key={t[0]} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>
                {t[0]}<span>{batches.filter(t[1]).length}</span>
              </button>
            ))}
          </div>
          <label className="tp-find">
            <Search aria-hidden />
            <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search" aria-label="Search batches" />
          </label>
        </>
      ) : null}
      <button type="button" className="ha-add" aria-label="Add a batch" title="Add a batch" onClick={openCreateBatch}>
        <Plus strokeWidth={2.4} aria-hidden />
      </button>
    </header>
  );

  return (
    <DashboardLayout>
      <div className="hm barred" ref={home}>
        {isError && !batches ? (
          <>
            {bar}
            <Card className="hm-note">
              <h2>The batches did not load</h2>
              <p>Check your connection and try again.</p>
              <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
            </Card>
          </>
        ) : (
          <div className={cn("tp-grid ex bc", !open && "alone", rows.length < 7 && "few")} ref={listRef} aria-busy={!batches}>
            <Card className={cn("tp-card", !batches && "hm-wait")}>
              {bar}
              {!batches ? null : rows.length ? (
                <BatchTable key={`${tab[0]}|${q}`} rows={rows} selected={open} onPick={pick} />
              ) : (
                <div className="tp-none">
                  <p>{q ? "No batch matches this search." : batches.length ? "No batches here." : "No batches yet."}</p>
                  {batches.length ? null : <button type="button" className="hm-btn" onClick={openCreateBatch}>Add the first one</button>}
                </div>
              )}
            </Card>
            {open ? (
              <BatchSide
                key={open.id}
                batch={open}
                onClose={close}
                onEdit={() => handleEditBatch(open)}
                onStudents={() => {
                  setSelectedBatchId(open.id);
                  setOpenEnrollDialog(true);
                }}
                onDelete={() => handleDeleteBatch(open)}
              />
            ) : null}
          </div>
        )}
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
                        <FormLabel className={glassLabel}>{name === "startDate" ? "Start date" : "End date (optional)"}</FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <button
                                type="button"
                                className={cn(
                                  glassControl,
                                  "flex w-full items-center border px-3 text-left text-sm",
                                  !field.value && "text-ui-dim"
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
        courseTitle={selectedBatch?.courses.map((c) => c.title).join(", ") || undefined}
        students={students}
        tone="glass"
      />

      <Dialog open={openDeleteDialog} onOpenChange={setOpenDeleteDialog}>
        <DialogContent className="max-w-md gap-0 overflow-hidden rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden">
          <div className="px-6 pb-2 pt-6">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-ui-rose/15 text-ui-rose">
              <Trash2 className="h-6 w-6" aria-hidden />
            </div>
            <DialogHeader className="space-y-2 text-center">
              <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                Delete batch
              </DialogTitle>
              <DialogDescription className="text-center text-sm text-ui-dim">
                {batchToDelete && `Remove "${batchToDelete.name}"? This cannot be undone.`}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex gap-2 rounded-2xl border border-ui-amber/30 bg-ui-amber/10 p-3 text-sm text-ui-amber">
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
