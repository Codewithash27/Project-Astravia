import { useCallback, useState } from "react";
import { Card } from "@/components/dashboard/student-cards";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import DashboardLayout from "@/components/layout/dashboard-layout";
import ExamEditor from "@/components/exams/exam-editor";
import { ExamAllowRetakeDialog } from "@/components/exams/exam-allow-retake-dialog";
import { ExamSide, ExamTable, stateOf, type ExamRow, type ExamState } from "@/components/exams/exam-table";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Plus, Search, Trash2 } from "lucide-react";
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
import { apiRequest, queryClient } from "@/lib/queryClient";
import { wantsNew } from "@/lib/wants-new";
import { useEscape } from "@/hooks/use-escape";
import { useOpenFirst } from "@/hooks/use-open-first";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

const TABS: [ExamState | "all", string][] = [
  ["all", "All"],
  ["live", "Live"],
  ["scheduled", "Scheduled"],
  ["closed", "Closed"],
];
const ORDER: ExamState[] = ["live", "scheduled", "closed"];

export default function AdminExams() {
  const [searchTerm, setSearchTerm] = useState("");
  const [tab, setTab] = useState<ExamState | "all">("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [selectedExam, setSelectedExam] = useState<ExamRow | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isEditorOpen, setIsEditorOpen] = useState(wantsNew);
  const [retakeExam, setRetakeExam] = useState<ExamRow | null>(null);
  const { toast } = useToast();
  const now = useNow();

  // Under the "/api/exams" key, so everything that refreshes the exams refreshes this too. Results also change on other
  // pages, so it is read again each time the page opens.
  const { data: exams, isError, refetch } = useQuery<ExamRow[]>({
    queryKey: ["/api/exams", "admin"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/exams")).json(),
    staleTime: 0,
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

  const openDeleteDialog = (exam: ExamRow) => {
    setSelectedExam(exam);
    setIsDeleteDialogOpen(true);
  };

  const handleCreateExam = () => {
    setSelectedExam(null);
    setIsEditorOpen(true);
  };

  const handleEditExam = (exam: ExamRow) => {
    setSelectedExam(exam);
    setIsEditorOpen(true);
  };

  const close = useCallback(() => setOpenId(null), []);
  useEscape(openId !== null, close);

  const term = searchTerm.trim().toLowerCase();
  const rows = (exams ?? [])
    .filter((e) => (tab === "all" || stateOf(e, now) === tab) && (!term || `${e.title} ${e.course?.title ?? ""} ${e.description}`.toLowerCase().includes(term)))
    .sort((a, b) => ORDER.indexOf(stateOf(a, now)) - ORDER.indexOf(stateOf(b, now)) || b.id - a.id);
  const open = rows.find((e) => e.id === openId);

  const home = useOpenFirst(exams && rows, tab, setOpenId);

  // The menu already names the page, so the title only shows on a phone and the tabs stand with the list.
  const bar = (
    <header className="hm-top co-top tp-bar">
      <MobileMenuButton />
      <h1>Exams</h1>
      {exams?.length ? (
        <>
          <div className="tp-tabs" role="group" aria-label="Which exams">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={id === tab} onClick={() => setTab(id)}>
                {label}<span>{id === "all" ? exams.length : exams.filter((e) => stateOf(e, now) === id).length}</span>
              </button>
            ))}
          </div>
          <label className="tp-find">
            <Search aria-hidden />
            <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search" aria-label="Search exams" />
          </label>
        </>
      ) : null}
      <button type="button" className="ha-add" aria-label="Add an exam" title="Add an exam" onClick={handleCreateExam}>
        <Plus strokeWidth={2.4} aria-hidden />
      </button>
    </header>
  );

  return (
    <DashboardLayout>
      <div className="hm barred" ref={home}>
        {isError && !exams ? (
          <>
            {bar}
            <Card className="hm-note">
              <h2>The exams did not load</h2>
              <p>Check your connection and try again.</p>
              <button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button>
            </Card>
          </>
        ) : (
          <div className={cn("tp-grid ex", !open && "alone", rows.length < 7 && "few")} aria-busy={!exams}>
            <Card className={cn("tp-card", !exams && "hm-wait")}>
              {bar}
              {!exams ? null : rows.length ? (
                <ExamTable key={`${tab}|${term}`} rows={rows} now={now} selected={open} onPick={(e) => setOpenId(e.id === open?.id ? null : e.id)} />
              ) : (
                <div className="tp-none">
                  <p>{term ? "No exam matches this search." : exams.length ? "No exams here." : "No exams yet."}</p>
                  {exams.length ? null : <button type="button" className="hm-btn" onClick={handleCreateExam}>Add the first one</button>}
                </div>
              )}
            </Card>
            {open ? (
              <ExamSide
                key={open.id}
                exam={open}
                now={now}
                saving={publishMutation.isPending}
                onClose={close}
                onShow={(show) => publishMutation.mutate({ examId: open.id, acceptingResponses: show })}
                onEdit={() => handleEditExam(open)}
                onRetake={() => setRetakeExam(open)}
                onDelete={() => openDeleteDialog(open)}
              />
            ) : null}
          </div>
        )}
      </div>

      <ExamEditor
        open={isEditorOpen}
        onOpenChange={setIsEditorOpen}
        courses={courses}
        batches={batches}
        exam={selectedExam ? { ...selectedExam, acceptingResponses: selectedExam.acceptingResponses !== false } : undefined}
      />

      <ExamAllowRetakeDialog
        exam={retakeExam ? { id: retakeExam.id, title: retakeExam.title, courseId: retakeExam.courseId } : null}
        open={!!retakeExam}
        onOpenChange={(open) => {
          if (open) return;
          setRetakeExam(null);
          // An allowed retake takes the old result away.
          queryClient.invalidateQueries({ queryKey: ["/api/exams"] });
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
