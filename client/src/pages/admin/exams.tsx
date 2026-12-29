import { useMemo, useState } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { FactLine } from "@/components/dashboard/fact-line";
import { PageHead, PageNote } from "@/components/dashboard/page-parts";
import { TablePager } from "@/components/ui/table-pager";
import DashboardLayout from "@/components/layout/dashboard-layout";
import ExamEditor from "@/components/exams/exam-editor";
import { Button } from "@/components/ui/button";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { AlertTriangle, ClipboardList, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { ExamAllowRetakeDialog } from "@/components/exams/exam-allow-retake-dialog";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useClientPagination } from "@/hooks/use-client-pagination";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { examPhase, examWhen } from "@shared/exam-window";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

function isPublished(exam: any) {
  return exam?.acceptingResponses !== false;
}

type BoardView = "live" | "scheduled" | "closed";

function boardOf(exam: any, now: number): BoardView {
  const phase = examPhase(exam, now);
  if (!isPublished(exam) || phase === "over") return "closed";
  return phase === "soon" ? "scheduled" : "live";
}

const TABS: [BoardView | "all", string][] = [
  ["all", "All"],
  ["live", "Live"],
  ["scheduled", "Scheduled"],
  ["closed", "Closed"],
];
const CHIP: Record<BoardView, [string, string]> = { live: ["lime", "Live"], scheduled: ["cyan", "Scheduled"], closed: ["muted", "Closed"] };
const ORDER: BoardView[] = ["live", "scheduled", "closed"];

export default function AdminExams() {
  const [searchTerm, setSearchTerm] = useState("");
  const [courseFilter, setCourseFilter] = useState<number | null>(null);
  const [boardView, setBoardView] = useState<BoardView | "all">("all");
  const [selectedExam, setSelectedExam] = useState<any>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [retakeExam, setRetakeExam] = useState<any>(null);
  const { toast } = useToast();
  const now = useNow();

  const { data: exams = [], isLoading } = useQuery({
    queryKey: ["/api/exams"],
  });

  const { data: courses = [] } = useQuery<{ id: number; title: string }[]>({
    queryKey: ["/api/courses"],
  });

  const { data: batches = [] } = useQuery<
    { id: number; name: string; courseId: number; batchCode?: string }[]
  >({
    queryKey: ["/api/batches"],
  });

  const deleteExamMutation = useMutation({
    mutationFn: async (examId: number) => {
      await apiRequest("DELETE", `/api/exams/${examId}`);
    },
    onSuccess: () => {
      toast({
        title: "Exam deleted successfully",
        description: `${selectedExam?.title} has been deleted`,
      });
      setIsDeleteDialogOpen(false);
      setSelectedExam(null);
      queryClient.invalidateQueries({ queryKey: ["/api/exams"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to delete exam",
        description: error.message || "There was an error deleting the exam",
        variant: "destructive",
      });
    },
  });

  const publishMutation = useMutation({
    mutationFn: async ({
      examId,
      acceptingResponses,
    }: {
      examId: number;
      acceptingResponses: boolean;
    }) => {
      const res = await apiRequest("PUT", `/api/exams/${examId}`, {
        acceptingResponses,
      });
      return res.json();
    },
    onSuccess: (_data, vars) => {
      toast({
        title: vars.acceptingResponses ? "Exam published" : "Exam unpublished",
        description: vars.acceptingResponses
          ? "Assigned students can now see and take this exam."
          : "Students can no longer submit this exam.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/exams"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to update exam",
        description: error.message || "Could not change publish status",
        variant: "destructive",
      });
    },
  });

  const handleDeleteExam = () => {
    if (!selectedExam) return;
    deleteExamMutation.mutate(selectedExam.id);
  };

  const openDeleteDialog = (exam: any) => {
    setSelectedExam(exam);
    setIsDeleteDialogOpen(true);
  };

  const handleCreateExam = () => {
    setSelectedExam(null);
    setIsEditorOpen(true);
  };

  const handleEditExam = (exam: any) => {
    setSelectedExam(exam);
    setIsEditorOpen(true);
  };

  const getCourseName = (courseId: number) => {
    const course = (courses as any[]).find((c: any) => c.id === courseId);
    return course ? course.title : "Unknown Course";
  };

  const list = exams as any[];
  const inState = (state: BoardView) => list.filter((exam) => boardOf(exam, now) === state).length;
  const courseIds = Array.from(new Set(list.map((exam) => Number(exam.courseId))));
  const term = searchTerm.trim().toLowerCase();
  const found = list
    .filter(
      (exam) =>
        (boardView === "all" || boardOf(exam, now) === boardView) &&
        (courseFilter == null || Number(exam.courseId) === courseFilter) &&
        (!term || `${exam.title} ${getCourseName(exam.courseId)} ${exam.description ?? ""}`.toLowerCase().includes(term)),
    )
    .sort((a, b) => ORDER.indexOf(boardOf(a, now)) - ORDER.indexOf(boardOf(b, now)) || Number(b.id) - Number(a.id));
  const { page, setPage, pageCount, pageSize, total, pageItems } = useClientPagination(found);

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead crumb="Academics / Exams" title="Exam board">
          <div className="uex-tools">
            <HeaderIconButton label="New exam" icon={<Plus strokeWidth={2.4} aria-hidden />} onClick={handleCreateExam} />
          </div>
          <FactLine
            items={[
              [isLoading ? "—" : inState("live"), "live now"],
              inState("scheduled") ? [inState("scheduled"), "scheduled"] : null,
              inState("closed") ? [inState("closed"), "closed"] : null,
            ]}
          />
        </PageHead>
        <section className="dsh-card dt-card">
          <div className="cmt-card-head">
            <div className="crt-tabs" role="group" aria-label="Filter exams by status">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={boardView === id}
                  className={cn(boardView === id && "on")}
                  onClick={() => {
                    setBoardView(id);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="dt-tools">
              <select
                className="dt-pick"
                aria-label="Course"
                value={courseFilter ?? ""}
                onChange={(e) => {
                  setCourseFilter(e.target.value ? Number(e.target.value) : null);
                  setPage(1);
                }}
              >
                <option value="">All courses</option>
                {courseIds.map((id) => (
                  <option key={id} value={id}>
                    {getCourseName(id)}
                  </option>
                ))}
              </select>
              <label className="res-search crt-search">
                <Search strokeWidth={2} aria-hidden />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search exams..."
                  aria-label="Search exams"
                />
              </label>
            </div>
          </div>
          {isLoading ? (
            <div className="res-list">
              <DashSkeleton />
            </div>
          ) : found.length === 0 ? (
            list.length ? (
              <PageNote title="No exams found" text="No exam matches your search or filter." />
            ) : (
              <PageNote title="No exams yet" text="Create the first one and choose who can take it.">
                <button type="button" className="dsh-btn lime" onClick={handleCreateExam}>
                  <Plus size={16} strokeWidth={2.4} aria-hidden />
                  New exam
                </button>
              </PageNote>
            )
          ) : (
            <table className="dt">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Exam</th>
                  <th scope="col" className="lo">Course</th>
                  <th scope="col" className="mid">Duration</th>
                  <th scope="col" className="mid">Status</th>
                  <th scope="col" className="act">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((exam) => {
                  const published = isPublished(exam);
                  const [tone, label] = CHIP[boardOf(exam, now)];
                  const when = examWhen(exam, now);
                  const minutes = Number(exam.duration ?? 60);
                  return (
                    <tr key={exam.id}>
                      <td>
                        <button type="button" className="bat-name" onClick={() => handleEditExam(exam)}>
                          <span className="bat-avatar">
                            <ClipboardList size={18} aria-hidden />
                          </span>
                          <span>
                            <strong>{exam.title}</strong>
                            {exam.description?.trim() ? <small className="dt-line">{exam.description}</small> : null}
                            <small className="dt-phone">
                              {label}, {minutes} min
                            </small>
                          </span>
                        </button>
                      </td>
                      <td className="lo">
                        <b>{getCourseName(exam.courseId)}</b>
                      </td>
                      <td className="mid">
                        <b className="nw">{minutes} min</b>
                        <small>{exam.examType === "mcq" ? "MCQ" : "Theory"}</small>
                      </td>
                      <td className="mid">
                        <span className={cn("res-chip", tone)}>{label}</span>
                        {when ? <small className="dt-when">{when}</small> : null}
                      </td>
                      <td className="act">
                        <span>
                          <ActionTooltip label={published ? "Hide from students" : "Show to students"} className="course-tip">
                            <button
                              type="button"
                              role="switch"
                              className="dt-switch"
                              aria-checked={published}
                              aria-label={`${exam.title}, visible to students`}
                              disabled={publishMutation.isPending}
                              onClick={() => publishMutation.mutate({ examId: exam.id, acceptingResponses: !published })}
                            />
                          </ActionTooltip>
                          <ActionTooltip label="Allow retake" className="course-tip">
                            <button type="button" className="crt-icon" aria-label="Allow retake" onClick={() => setRetakeExam(exam)}>
                              <RotateCcw size={16} aria-hidden />
                            </button>
                          </ActionTooltip>
                          <ActionTooltip label="Edit exam" className="course-tip">
                            <button type="button" className="crt-icon" aria-label="Edit exam" onClick={() => handleEditExam(exam)}>
                              <Pencil size={16} aria-hidden />
                            </button>
                          </ActionTooltip>
                          <ActionTooltip label="Delete exam" className="course-tip">
                            <button type="button" className="crt-icon danger" aria-label="Delete exam" onClick={() => openDeleteDialog(exam)}>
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
            <TablePager page={page} pageCount={pageCount} pageSize={pageSize} total={total} noun={total === 1 ? "exam" : "exams"} onPage={setPage} />
          ) : null}
        </section>
      </div>

      <ExamEditor
        open={isEditorOpen}
        onOpenChange={setIsEditorOpen}
        courses={courses}
        batches={batches}
        exam={selectedExam}
      />

      <ExamAllowRetakeDialog
        exam={retakeExam ? { id: retakeExam.id, title: retakeExam.title, courseId: retakeExam.courseId } : null}
        open={!!retakeExam}
        onOpenChange={(open) => {
          if (!open) setRetakeExam(null);
        }}
      />

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-md border-ui-veil/10 bg-ui-card text-ui-ink">
          <DialogHeader>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-ui-rose/15">
              <Trash2 className="h-6 w-6 text-ui-rose" />
            </div>
            <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-xl font-medium">
              Delete Exam
            </DialogTitle>
            <DialogDescription className="text-center text-ui-dim">
              {selectedExam &&
                `Are you sure you want to delete "${selectedExam.title}"? This action cannot be undone.`}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl border border-ui-amber/30 bg-ui-amber/10 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-ui-amber" />
              <div className="text-sm text-ui-ink">
                <p className="font-medium">This will permanently delete:</p>
                <ul className="mt-1 list-inside list-disc space-y-1 text-ui-dim">
                  <li>The exam and all questions</li>
                  <li>Student attempts and grades for this exam</li>
                </ul>
              </div>
            </div>
          </div>

          <DialogFooter className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => setIsDeleteDialogOpen(false)}
              disabled={deleteExamMutation.isPending}
              className="flex-1 rounded-full border-ui-veil/10 bg-transparent text-ui-ink"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteExam}
              disabled={deleteExamMutation.isPending}
              className="flex-1 gap-2 rounded-full"
            >
              {deleteExamMutation.isPending ? "Deleting..." : "Delete Exam"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
