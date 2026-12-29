import { useMemo, useState } from "react";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { FactLine } from "@/components/dashboard/fact-line";
import { PageHead, PageNote } from "@/components/dashboard/page-parts";
import { TablePager } from "@/components/ui/table-pager";
import { Person } from "@/components/dashboard/person";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Check, Eye, Pencil, RotateCcw, Search, X } from "lucide-react";
import { ExamAllowRetakeDialog } from "@/components/exams/exam-allow-retake-dialog";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { useToast } from "@/hooks/use-toast";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { useClientPagination } from "@/hooks/use-client-pagination";
import { cn } from "@/lib/utils";
import { getQuestionImageUrl, getCleanQuestionText } from "@/components/exams/exam-view";
import { sanitizeMcqQuestionStem } from "@/lib/exam-mcq";
import {
  getAttemptGradingMeta,
  isPendingManualReview,
  normalizeExamType,
  type GradingTone,
} from "@shared/grading";

type ExamAttempt = {
  id: number;
  userId: number;
  examId: number;
  startedAt: string;
  completedAt: string | null;
  answers: Record<string, string>;
  feedback: string | null;
  reviewedAt: string | null;
  user: {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
  };
  score?: number | null;
  maxScore?: number | null;
  exam: {
    id: number;
    title: string;
    description: string;
    examType?: string;
  };
};

function gradingInput(attempt: ExamAttempt) {
  return {
    completedAt: attempt.completedAt,
    reviewedAt: attempt.reviewedAt,
    examType: attempt.exam.examType,
    score: attempt.score,
    maxScore: attempt.maxScore,
    feedback: attempt.feedback,
  };
}

type Question = {
  id: number;
  text: string;
  order: number;
  examId: number;
  imageUrl?: string | null;
  /** What a good written answer says, for the teacher only. */
  modelAnswer?: string | null;
  options?: string[] | null;
  correctOption?: number | null;
};

type StatusFilter = "all" | "needs" | "graded" | "progress";

const TABS: [StatusFilter, string][] = [
  ["all", "All"],
  ["needs", "To grade"],
  ["graded", "Graded"],
  ["progress", "In progress"],
];
const CHIP: Record<GradingTone, string> = { needs: "amber", graded: "lime", progress: "muted" };

function sortAttempts(list: ExamAttempt[]) {
  const rank: Record<GradingTone, number> = { needs: 0, progress: 1, graded: 2 };
  return [...list].sort((a, b) => {
    const ra = rank[getAttemptGradingMeta(gradingInput(a)).tone];
    const rb = rank[getAttemptGradingMeta(gradingInput(b)).tone];
    if (ra !== rb) return ra - rb;
    const da = a.completedAt ? new Date(a.completedAt).getTime() : 0;
    const db = b.completedAt ? new Date(b.completedAt).getTime() : 0;
    return db - da;
  });
}

function formatSubmitted(completedAt: string | null) {
  if (!completedAt) return "Not submitted";
  return new Date(completedAt).toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Null until there are marks: written papers get them from a teacher. */
function scorePercent({ score, maxScore }: ExamAttempt): number | null {
  return score == null || !maxScore ? null : Math.round((score / maxScore) * 100);
}

function matchesStatusFilter(attempt: ExamAttempt, filter: StatusFilter): boolean {
  const input = gradingInput(attempt);
  const meta = getAttemptGradingMeta(input);
  if (filter === "all") return true;
  if (filter === "progress") return meta.tone === "progress";
  if (filter === "needs") return isPendingManualReview(input);
  if (filter === "graded") return meta.tone === "graded";
  return true;
}

/** One handed-in paper. MCQs are already marked, so they are only shown; written ones get their marks here. */
function Paper({ attempt, onClose }: { attempt: ExamAttempt; onClose: () => void }) {
  const { toast } = useToast();
  const isMcq = normalizeExamType(attempt.exam.examType) === "mcq";
  const [marks, setMarks] = useState(attempt.score?.toString() ?? "");
  const [outOf, setOutOf] = useState(attempt.maxScore?.toString() ?? "");
  const [feedback, setFeedback] = useState(attempt.feedback ?? "");
  const { data: questions, isError } = useQuery<Question[]>({ queryKey: [`/api/exams/${attempt.examId}/questions`] });
  const total = Number(outOf || (questions?.length ?? 0) * 10);

  const save = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/admin/exam-attempts/${attempt.id}/grade`, { score: Number(marks), maxScore: total, feedback }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/exam-attempts"] });
      toast({ title: "Marks saved", description: `${attempt.user.firstName} can see ${marks} of ${total} in Results.` });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(next) => !next && !save.isPending && onClose()}>
      <DialogContent
        className="ann-view paper max-h-[92vh] max-w-2xl gap-0 overflow-y-auto rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-0 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)] [&>button.absolute]:hidden"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <header>
          <div>
            <DialogTitle className="font-[Fraunces,Georgia,serif] text-[28px] font-medium leading-tight tracking-[-0.03em]">
              {attempt.user.firstName} {attempt.user.lastName}
            </DialogTitle>
            <DialogDescription className="mt-2 text-sm text-ui-dim">
              {attempt.exam.title}, submitted {formatSubmitted(attempt.completedAt)}
            </DialogDescription>
          </div>
          {isMcq && attempt.maxScore ? (
            <p className="paper-score">
              <b>
                {attempt.score} of {attempt.maxScore}
              </b>
              correct
            </p>
          ) : null}
          <DialogClose className="crt-icon" aria-label="Close">
            <X size={17} aria-hidden />
          </DialogClose>
        </header>
        <ol className="paper-list">
          {isError ? <li>Could not load the questions. Close this and try again.</li> : null}
          {questions?.map((q, n) => {
            const answer = String(attempt.answers?.[q.id] ?? "").trim();
            const image = getQuestionImageUrl(q);
            const options = isMcq ? q.options ?? [] : [];
            const text = getCleanQuestionText(q.text);
            return (
              <li key={q.id}>
                <h3>
                  {n + 1}. {isMcq ? sanitizeMcqQuestionStem(text, options) : text}
                </h3>
                {image ? <img src={image} alt={`Diagram for question ${n + 1}`} /> : null}
                {options.length ? (
                  <ul>
                    {options.map((option, k) => {
                      const right = k === q.correctOption;
                      const picked = option.trim().toLowerCase() === answer.toLowerCase();
                      return (
                        <li key={k} className={cn(right ? "right" : picked && "wrong")}>
                          {right ? <Check size={16} aria-hidden /> : picked ? <X size={16} aria-hidden /> : <i />}
                          <span>{option}</span>
                          {picked ? <em>Their answer</em> : right ? <em>Correct answer</em> : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="paper-answer">{answer || "Not answered"}</p>
                )}
                {options.length && !answer ? <small>Not answered</small> : null}
                {!isMcq && q.modelAnswer ? (
                  <p className="paper-model">
                    <b>What to look for</b>
                    {q.modelAnswer}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
        {isMcq ? null : (
          <form
            className="paper-marks"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <div className="paper-total">
              <label className="pkg-field">
                <span>Marks</span>
                <input type="number" required min={0} max={total || undefined} step={1} value={marks} onChange={(e) => setMarks(e.target.value)} />
              </label>
              <label className="pkg-field">
                <span>Out of</span>
                <input type="number" required min={1} max={1000} step={1} value={outOf || total || ""} onChange={(e) => setOutOf(e.target.value)} />
              </label>
            </div>
            <label className="pkg-field">
              <span>Feedback for {attempt.user.firstName}</span>
              <textarea required rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
            </label>
            {save.error ? (
              <p className="frm-error" role="alert">
                {save.error.message}
              </p>
            ) : null}
            <button type="submit" className="tex-btn lime" disabled={save.isPending || !questions}>
              {save.isPending ? "Saving..." : "Save marks"}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function GradingPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [examFilter, setExamFilter] = useState<string | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<ExamAttempt | null>(null);
  const [retakeForAttempt, setRetakeForAttempt] = useState<ExamAttempt | null>(null);

  const { data: examAttempts, isLoading } = useQuery({
    queryKey: ["/api/admin/exam-attempts"],
    queryFn: async () => {
      const response = await apiRequest("GET", "/api/admin/exam-attempts");
      return await response.json();
    },
  });

  const stats = useMemo(() => {
    const list = (examAttempts as ExamAttempt[] | undefined) ?? [];
    let needs = 0;
    let graded = 0;
    let progress = 0;
    for (const attempt of list) {
      const input = gradingInput(attempt);
      if (isPendingManualReview(input)) needs += 1;
      else if (getAttemptGradingMeta(input).tone === "graded") graded += 1;
      else progress += 1;
    }
    return { total: list.length, needs, graded, progress };
  }, [examAttempts]);

  const examTitles = useMemo(
    () => Array.from(new Set(((examAttempts as ExamAttempt[] | undefined) ?? []).map((a) => a.exam.title))).sort(),
    [examAttempts],
  );

  const filteredAttempts = useMemo(() => {
    const list = (examAttempts as ExamAttempt[] | undefined) ?? [];
    const q = searchTerm.toLowerCase();
    const filtered = list.filter((attempt) => {
      if (examFilter && attempt.exam.title !== examFilter) return false;
      const matchesSearch =
        !q ||
        attempt.user.firstName.toLowerCase().includes(q) ||
        attempt.user.lastName.toLowerCase().includes(q) ||
        attempt.exam.title.toLowerCase().includes(q);
      if (!matchesSearch) return false;
      return matchesStatusFilter(attempt, statusFilter);
    });
    return sortAttempts(filtered);
  }, [examAttempts, searchTerm, statusFilter, examFilter]);

  const { page, setPage, pageCount, pageSize, total, pageItems } = useClientPagination(filteredAttempts);

  return (
    <DashboardLayout>
      <div className="dsh res">
        <PageHead crumb="Academics / Grading" title="Exam grading">
          <FactLine
            items={[
              [isLoading ? "—" : stats.needs, "to grade"],
              [isLoading ? "—" : stats.graded, "graded"],
              stats.progress ? [stats.progress, "in progress"] : null,
            ]}
          />
        </PageHead>
        <section className="dsh-card dt-card">
          <div className="cmt-card-head">
            <div className="crt-tabs" role="group" aria-label="Filter submissions by status">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={statusFilter === id}
                  className={cn(statusFilter === id && "on")}
                  onClick={() => {
                    setStatusFilter(id);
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
                aria-label="Exam"
                value={examFilter ?? ""}
                onChange={(e) => {
                  setExamFilter(e.target.value || null);
                  setPage(1);
                }}
              >
                <option value="">All exams</option>
                {examTitles.map((title) => (
                  <option key={title}>{title}</option>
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
                  placeholder="Search student or exam..."
                  aria-label="Search student or exam"
                />
              </label>
            </div>
          </div>
          {isLoading ? (
            <div className="res-list">
              <DashSkeleton />
            </div>
          ) : filteredAttempts.length === 0 ? (
            stats.total ? (
              statusFilter === "needs" && !searchTerm && !examFilter ? (
                <PageNote title="All graded" text="Nothing is waiting for you." />
              ) : (
                <PageNote title="Nothing found" text="No submission matches your search or filter." />
              )
            ) : (
              <PageNote title="No submissions yet" text="They show up here as soon as a student starts an exam." />
            )
          ) : (
            <table className="dt">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col" className="mid">Exam</th>
                  <th scope="col" className="lo">Submitted</th>
                  <th scope="col" className="lo">Score</th>
                  <th scope="col" className="mid">Status</th>
                  <th scope="col" className="act">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((attempt) => {
                  const meta = getAttemptGradingMeta(gradingInput(attempt));
                  const isMcq = normalizeExamType(attempt.exam.examType) === "mcq";
                  const pct = attempt.completedAt ? scorePercent(attempt) : null;
                  const student = `${attempt.user.firstName} ${attempt.user.lastName}`.trim();
                  const open = meta.tone === "needs" ? "Grade" : isMcq ? "View answers" : "View or change marks";
                  return (
                    <tr key={attempt.id}>
                      <td>
                        <div className="bat-name still">
                          <Person name={student} photo={null} />
                          <span>
                            <strong>{student}</strong>
                            <small className="dt-line">@{attempt.user.username}</small>
                            <small className="dt-phone">
                              {attempt.exam.title}, {meta.label.toLowerCase()}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td className="mid">
                        <b>{attempt.exam.title}</b>
                        <small>{isMcq ? "MCQ" : "Theory"}</small>
                      </td>
                      <td className="lo">
                        <b className={cn("nw", !attempt.completedAt && "dim")}>{formatSubmitted(attempt.completedAt)}</b>
                      </td>
                      <td className="lo">
                        {pct == null ? (
                          <b className="dim">—</b>
                        ) : (
                          <div className="prog">
                            <b>
                              {attempt.score} of {attempt.maxScore}
                            </b>
                            <div className="rpt-track">
                              <i style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="mid">
                        <span className={cn("res-chip", CHIP[meta.tone])}>{meta.label}</span>
                      </td>
                      <td className="act">
                        <span>
                          {attempt.completedAt ? (
                            <ActionTooltip label={open} className="course-tip">
                              <button type="button" className={cn("crt-icon", meta.tone === "needs" && "go")} aria-label={`${open}: ${student}, ${attempt.exam.title}`} onClick={() => setSelectedAttempt(attempt)}>
                                {meta.tone === "needs" ? <Pencil size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                              </button>
                            </ActionTooltip>
                          ) : null}
                          <ActionTooltip label="Allow retake" className="course-tip">
                            <button type="button" className="crt-icon" aria-label="Allow retake" onClick={() => setRetakeForAttempt(attempt)}>
                              <RotateCcw size={16} aria-hidden />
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
            <TablePager page={page} pageCount={pageCount} pageSize={pageSize} total={total} noun={total === 1 ? "submission" : "submissions"} onPage={setPage} />
          ) : null}
        </section>
      </div>

      {selectedAttempt ? <Paper key={selectedAttempt.id} attempt={selectedAttempt} onClose={() => setSelectedAttempt(null)} /> : null}

      <ExamAllowRetakeDialog
        exam={
          retakeForAttempt
            ? { id: retakeForAttempt.examId, title: retakeForAttempt.exam.title }
            : null
        }
        open={!!retakeForAttempt}
        initialUserId={retakeForAttempt?.userId}
        onOpenChange={(open) => {
          if (!open) setRetakeForAttempt(null);
        }}
      />
    </DashboardLayout>
  );
}
