import { useState, useEffect, useCallback, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  LogOut,
  AlertTriangle,
  Check,
  Award,
  X,
  Target,
} from "lucide-react";
import {
  normalizeExamType,
  mcqEncouragement,
  OPTION_LETTERS,
  sanitizeMcqQuestionStem,
} from "@/lib/exam-mcq";
import { BrandMark, BrandWordmark } from "@/components/brand/BrandMark";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ExamQuestion = {
  id: number;
  text: string;
  order: number;
  imageUrl?: string | null;
  options?: string[] | null;
};

type SubmitScoreSummary = {
  score: number;
  maxScore: number;
  percent: number;
  feedback: string;
  questionResults?: Record<number, boolean>;
};

type ExamViewProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  exam?: {
    id: number;
    title: string;
    description: string;
    duration?: number;
    acceptingResponses?: boolean;
    examType?: string;
  };
  /** dialog kept for compatibility; page = MCQ-style secure shell */
  mode?: "dialog" | "page";
};

function formatTime(seconds: number) {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function getQuestionImageUrl(q: any): string | null {
  if (!q) return null;
  if (q.imageUrl && typeof q.imageUrl === "string" && q.imageUrl.trim() !== "") {
    return q.imageUrl.trim();
  }
  if (q.image_url && typeof q.image_url === "string" && q.image_url.trim() !== "") {
    return q.image_url.trim();
  }
  if (q.text && typeof q.text === "string") {
    const imgMatch =
      q.text.match(/\[IMG:(https?:\/\/[^\s\]]+|\/uploads\/[^\s\]]+)\]/i) ||
      q.text.match(/!\[.*?\]\((https?:\/\/[^\s\)]+|\/uploads\/[^\s\)]+)\)/i) ||
      q.text.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
    if (imgMatch) {
      return imgMatch[1];
    }
  }
  return null;
}

export function getCleanQuestionText(text: string): string {
  if (!text) return "";
  return text
    .replace(/\[IMG:(https?:\/\/[^\s\]]+|\/uploads\/[^\s\]]+)\]/gi, "")
    .replace(/!\[.*?\]\((https?:\/\/[^\s\)]+|\/uploads\/[^\s\)]+)\)/gi, "")
    .replace(/<img[^>]*>/gi, "")
    .trim();
}

function parseStoredAnswers(
  raw: unknown,
  questions: ExamQuestion[]
): Record<number, string> {
  const initial: Record<number, string> = {};
  questions.forEach((q) => {
    initial[q.id] = "";
  });
  if (!raw) return initial;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === "object") {
      for (const q of questions) {
        const v =
          (parsed as Record<string, unknown>)[String(q.id)] ??
          (parsed as Record<string, unknown>)[q.id as unknown as string];
        if (typeof v === "string") initial[q.id] = v;
      }
    }
  } catch {
    // ignore
  }
  return initial;
}

function normalizeQuestionOptions(q: { options?: unknown }): string[] {
  if (!Array.isArray(q.options)) return [];
  return q.options.map((o) => String(o ?? "").trim()).filter(Boolean);
}

function displayQuestionStem(q: ExamQuestion | undefined, isMcq: boolean): string {
  if (!q) return "";
  const base = getCleanQuestionText(q.text);
  return isMcq ? sanitizeMcqQuestionStem(base, q.options ?? []) : base;
}

function scoreTone(percent: number): "good" | "mid" | "low" {
  if (percent >= 80) return "good";
  if (percent >= 60) return "mid";
  return "low";
}

function McqScoreRing({ percent, size = 120 }: { percent: number; size?: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.min(100, Math.max(0, percent)) / 100);
  const tone = scoreTone(percent);
  const stroke = tone === "good" ? "rgb(var(--c-accent))" : tone === "mid" ? "rgb(var(--c-amber))" : "rgb(var(--c-rose))";

  return (
    <div className="tex-ring" style={{ width: size, height: size }} role="img" aria-label={`Score ${percent}%`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(var(--c-veil) / 0.1)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <strong style={{ fontSize: size * 0.26 }}>{percent}%</strong>
    </div>
  );
}

export default function ExamView({
  open = true,
  onOpenChange,
  exam,
  mode = "page",
}: ExamViewProps) {
  const isPage = mode === "page";
  const isOpen = isPage ? true : Boolean(open);

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [examAttemptId, setExamAttemptId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitDialogOpen, setIsSubmitDialogOpen] = useState(false);
  const [isTimeWarningOpen, setIsTimeWarningOpen] = useState(false);
  const [isExitDialogOpen, setIsExitDialogOpen] = useState(false);
  const [violations, setViolations] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [submitScore, setSubmitScore] = useState<SubmitScoreSummary | null>(null);
  const { toast } = useToast();

  const isMcqExam = normalizeExamType(exam?.examType) === "mcq";

  const answersRef = useRef(answers);
  const questionsRef = useRef(questions);
  const jumpButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const examAttemptIdRef = useRef(examAttemptId);
  const isSubmittingRef = useRef(isSubmitting);
  const submittedRef = useRef(submitted);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  useEffect(() => {
    jumpButtonRefs.current[currentQuestionIndex]?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [currentQuestionIndex]);
  useEffect(() => {
    examAttemptIdRef.current = examAttemptId;
  }, [examAttemptId]);
  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);
  useEffect(() => {
    submittedRef.current = submitted;
  }, [submitted]);

  const closeExam = useCallback(() => {
    onOpenChange?.(false);
    if (isPage) {
      try {
        window.close();
      } catch {
        // ignore
      }
      window.location.href = "/student/upcoming-exams";
    }
  }, [onOpenChange, isPage]);

  const persistAnswers = useCallback(async () => {
    const attemptId = examAttemptIdRef.current;
    if (!attemptId || submittedRef.current) return;
    try {
      await apiRequest("PUT", `/api/exam-attempts/${attemptId}`, {
        answers: JSON.stringify(answersRef.current),
      });
    } catch {
      // best-effort save
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !exam) return;
    let cancelled = false;

    const start = async () => {
      try {
        if (exam.acceptingResponses === false) {
          toast({
            title: "Exam closed",
            description: "This exam is no longer accepting responses.",
            variant: "destructive",
          });
          closeExam();
          return;
        }

        const attemptResponse = await apiRequest("POST", "/api/exam-attempts", {
          examId: exam.id,
        });
        const attemptData = await attemptResponse.json();
        if (cancelled) return;
        setExamAttemptId(attemptData.id);

        const questionsResponse = await apiRequest(
          "GET",
          `/api/exams/${exam.id}/questions`
        );
        const questionsData = await questionsResponse.json();
        if (cancelled) return;

        const sorted = [...questionsData]
          .sort((a: any, b: any) => a.order - b.order)
          .map((q: any) => ({
            ...q,
            options: normalizeQuestionOptions(q),
          }));
        setQuestions(sorted);
        setAnswers(parseStoredAnswers(attemptData.answers, sorted));

        const secs = (exam.duration || 60) * 60;
        setTotalSeconds(secs);
        setTimeRemaining(attemptData.secondsLeft ?? secs); // less than the full time only once the exam has closed
        setIsLoading(false);
      } catch (error: any) {
        const msg = String(error?.message || "");
        toast({
          title: "Cannot start exam",
          description: msg.toLowerCase().includes("already submitted")
            ? "You have already submitted this exam. Only one attempt is allowed."
            : /opened yet|has closed|time for this exam/.test(msg)
              ? msg
              : "There was an error starting the exam. Please try again.",
          variant: "destructive",
        });
        closeExam();
      }
    };

    start();
    return () => {
      cancelled = true;
    };
  }, [isOpen, exam?.id]);

  const handleSubmitExam = useCallback(
    async (reason?: "manual" | "timeout" | "tab-switch") => {
      if (submittedRef.current || isSubmittingRef.current) return;
      const attemptId = examAttemptIdRef.current;
      if (!attemptId || !exam) return;
      if (exam.acceptingResponses === false) {
        toast({
          title: "Submission blocked",
          description: "This exam is no longer accepting responses.",
          variant: "destructive",
        });
        return;
      }

      setIsSubmitting(true);
      isSubmittingRef.current = true;
      try {
        const res = await apiRequest("PUT", `/api/exam-attempts/${attemptId}`, {
          completedAt: new Date().toISOString(),
          answers: JSON.stringify(answersRef.current),
        });
        const data = await res.json();
        setSubmitted(true);
        submittedRef.current = true;
        queryClient.invalidateQueries({ queryKey: ["/api/exam-attempts/user"] });

        const mcq =
          isMcqExam &&
          data.maxScore != null &&
          data.maxScore > 0 &&
          data.score != null;
        if (mcq) {
          const percent = Math.round((Number(data.score) / Number(data.maxScore)) * 100);
          const qr = data.questionResults as Record<number, boolean> | undefined;
          setSubmitScore({
            score: Number(data.score),
            maxScore: Number(data.maxScore),
            percent,
            feedback: String(data.feedback || ""),
            questionResults: qr,
          });
          toast({
            title:
              reason === "tab-switch"
                ? "Exam auto-submitted"
                : reason === "timeout"
                  ? "Time up — exam submitted"
                  : "MCQ exam submitted",
            description: `Your score: ${data.score} / ${data.maxScore} (${percent}%).`,
            variant: reason === "tab-switch" ? "destructive" : "default",
          });
          return;
        }

        toast({
          title:
            reason === "tab-switch"
              ? "Exam auto-submitted"
              : reason === "timeout"
                ? "Time up — exam submitted"
                : "Exam submitted",
          description:
            reason === "tab-switch"
              ? "You left the tab again. Your answers have been submitted."
              : "Your exam has been submitted. You cannot retake it.",
          variant: reason === "tab-switch" ? "destructive" : "default",
        });
        closeExam();
      } catch {
        toast({
          title: "Error submitting exam",
          description: "There was an error submitting your exam. Please try again.",
          variant: "destructive",
        });
      } finally {
        setIsSubmitting(false);
        isSubmittingRef.current = false;
        setIsSubmitDialogOpen(false);
      }
    },
    [exam, toast, closeExam, isMcqExam]
  );

  // Same anti-cheat as MCQ take-quiz: block copy/paste; 1st leave = warn, 2nd = auto-submit
  useEffect(() => {
    if (isLoading || submitted || !examAttemptId) return;

    const blockEvent = (e: Event) => {
      e.preventDefault();
      return false;
    };

    const onVisibility = () => {
      if (!document.hidden) return;
      setViolations((v) => {
        const next = v + 1;
        void persistAnswers();
        if (next === 1) {
          queueMicrotask(() => {
            toast({
              title: "Warning: tab switch detected",
              description: "Leaving this tab again will auto-submit your exam.",
              variant: "destructive",
            });
          });
        } else if (next >= 2) {
          queueMicrotask(() => {
            void handleSubmitExam("tab-switch");
          });
        }
        return next;
      });
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      void persistAnswers();
      e.preventDefault();
      e.returnValue = "";
      return "";
    };

    document.addEventListener("copy", blockEvent);
    document.addEventListener("cut", blockEvent);
    document.addEventListener("paste", blockEvent);
    document.addEventListener("contextmenu", blockEvent);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      document.removeEventListener("copy", blockEvent);
      document.removeEventListener("cut", blockEvent);
      document.removeEventListener("paste", blockEvent);
      document.removeEventListener("contextmenu", blockEvent);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [isLoading, submitted, examAttemptId, toast, persistAnswers, handleSubmitExam]);

  // Autosave answers every 5s (like MCQ draft)
  useEffect(() => {
    if (isLoading || submitted || !examAttemptId) return;
    const id = window.setInterval(() => {
      void persistAnswers();
    }, 5000);
    return () => window.clearInterval(id);
  }, [isLoading, submitted, examAttemptId, persistAnswers]);

  useEffect(() => {
    if (!isOpen || !exam || isLoading || timeRemaining <= 0 || submitted) return;
    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev === 300) setIsTimeWarningOpen(true);
        if (prev <= 1) {
          clearInterval(timer);
          void handleSubmitExam("timeout");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, exam, isLoading, timeRemaining, handleSubmitExam, submitted]);

  const answeredCount = Object.values(answers).filter((a) => a.trim() !== "").length;
  const progress =
    questions.length > 0
      ? ((currentQuestionIndex + 1) / questions.length) * 100
      : 0;
  const timerUrgent = timeRemaining > 0 && timeRemaining <= 60;
  const circumference = 2 * Math.PI * 42;
  const timePct =
    totalSeconds > 0
      ? Math.min(100, Math.max(0, (timeRemaining / totalSeconds) * 100))
      : 0;
  const dashOffset = circumference * (1 - timePct / 100);
  const currentQuestion = questions[currentQuestionIndex];
  const allAnswered = Object.values(answers).every((a) => a.trim() !== "");

  const dialogContentClass =
    "tex-dlg max-w-md gap-0 rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-7 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)]";

  const dialogs = (
    <>
      <AlertDialog open={isSubmitDialogOpen} onOpenChange={setIsSubmitDialogOpen}>
        <AlertDialogContent className={dialogContentClass}>
          <AlertDialogHeader className="space-y-2 text-left">
            <AlertDialogTitle className="tex-dlg-title">
              Submit this exam?
            </AlertDialogTitle>
            <AlertDialogDescription className="tex-dlg-text">
              {!allAnswered && (
                <span className="tex-dlg-warn">
                  <AlertTriangle size={15} aria-hidden />
                  {questions.length - answeredCount} unanswered question
                  {questions.length - answeredCount === 1 ? "" : "s"}.
                </span>
              )}
              Once submitted, you cannot change answers or retake this exam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="tex-dlg-actions">
            <AlertDialogCancel className="tex-btn ghost">Continue exam</AlertDialogCancel>
            <AlertDialogAction
              className="tex-btn lime"
              onClick={() => void handleSubmitExam("manual")}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Submitting..." : "Submit exam"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isTimeWarningOpen} onOpenChange={setIsTimeWarningOpen}>
        <AlertDialogContent className={dialogContentClass}>
          <AlertDialogHeader className="space-y-2 text-left">
            <span className="tex-dlg-icon amber">
              <AlertTriangle size={22} aria-hidden />
            </span>
            <AlertDialogTitle className="tex-dlg-title">
              Time is running out
            </AlertDialogTitle>
            <AlertDialogDescription className="tex-dlg-text">
              You have 5 minutes remaining to complete the exam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="tex-dlg-actions">
            <AlertDialogAction className="tex-btn lime">Continue</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isExitDialogOpen} onOpenChange={setIsExitDialogOpen}>
        <AlertDialogContent className={dialogContentClass}>
          <AlertDialogHeader className="space-y-2 text-left">
            <AlertDialogTitle className="tex-dlg-title">
              Leave exam?
            </AlertDialogTitle>
            <AlertDialogDescription className="tex-dlg-text">
              You can return later to finish if you have not submitted yet. After submit, only one
              attempt is allowed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="tex-dlg-actions">
            <AlertDialogCancel className="tex-btn ghost">Stay</AlertDialogCancel>
            <AlertDialogAction className="tex-btn rose" onClick={closeExam}>
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  const brand = (
    <div className="tex-brand">
      <BrandMark size="sm" />
      <div>
        <strong>
          <BrandWordmark />
        </strong>
        <span>Secure exam mode</span>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div className="tex tex-center">
        <div className="tex-spinner" aria-label="Loading exam" />
        <p className="tex-muted">Preparing your exam…</p>
        {dialogs}
      </div>
    );
  }

  if (submitted && submitScore) {
    const reviewQuestions = questionsRef.current;
    const tone = scoreTone(submitScore.percent);
    const correct = reviewQuestions.filter(
      (q) =>
        (submitScore.questionResults?.[q.id] ??
          submitScore.questionResults?.[String(q.id) as unknown as number]) === true
    ).length;
    return (
      <div className="tex">
        <header className="tex-bar">{brand}</header>
        <main className="tex-result">
          <section className="tex-card tex-score">
            <McqScoreRing percent={submitScore.percent} size={168} />
            <div className="tex-score-copy">
              <p className="tex-k">MCQ exam complete</p>
              <h1>{exam?.title}</h1>
              <p className={cn("tex-cheer", tone)}>
                <Award size={18} aria-hidden />
                {mcqEncouragement(submitScore.percent)}
              </p>
              <div className="tex-score-stats">
                <div>
                  <b>
                    {submitScore.score}
                    <small>/{submitScore.maxScore}</small>
                  </b>
                  <span>Correct answers</span>
                </div>
                <div>
                  <b>{submitScore.percent}%</b>
                  <span>Overall score</span>
                </div>
                <div>
                  <b>{reviewQuestions.length - correct}</b>
                  <span>To review</span>
                </div>
              </div>
            </div>
          </section>

          <section className="tex-card tex-review">
            <div className="tex-review-head">
              <Target size={16} aria-hidden />
              <h2>
                Question review
              </h2>
            </div>
            <ul>
              {reviewQuestions.map((q, idx) => {
                const ok =
                  submitScore.questionResults?.[q.id] ??
                  submitScore.questionResults?.[String(q.id) as unknown as number];
                const answered = (answersRef.current[q.id] || "").trim();
                return (
                  <li key={q.id} className={cn(ok === true && "ok", ok === false && "bad")}>
                    <span className="tex-review-mark" aria-hidden>
                      {ok === true ? <Check size={14} strokeWidth={3} /> : ok === false ? <X size={14} strokeWidth={3} /> : null}
                    </span>
                    <div>
                      <p>
                        Q{idx + 1}. {displayQuestionStem(q, true)}
                      </p>
                      <span>
                        Your answer: <b>{answered || "Not answered"}</b>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <button type="button" className="tex-btn lime wide" onClick={closeExam}>
            Back to exams
          </button>
        </main>
      </div>
    );
  }

  const currentAnswer = (answers[currentQuestion?.id] || "").trim();
  const closed = exam?.acceptingResponses === false;

  return (
    <div className="tex">
      <header className="tex-bar">
        {brand}
        <p className="tex-bar-title">{exam?.title || (isMcqExam ? "MCQ Exam" : "Written Exam")}</p>
        <div className="tex-bar-side">
          {!submitted && violations > 0 && (
            <span className="tex-warn">
              <AlertTriangle size={13} aria-hidden />
              {violations} warning{violations > 1 ? "s" : ""}
            </span>
          )}
          <button type="button" className="tex-btn ghost sm" onClick={() => setIsExitDialogOpen(true)}>
            <LogOut size={14} aria-hidden />
            Exit
          </button>
        </div>
      </header>

      <main className="tex-arena">
        <aside className="tex-card tex-rail">
          <div>
            <p className="tex-k">{isMcqExam ? "MCQ exam" : "Written exam"}</p>
            <p className="tex-qnum">
              Question {currentQuestionIndex + 1}
              <small> / {questions.length}</small>
            </p>
          </div>

          <div className={cn("tex-timer", timerUrgent && "urgent")} role="timer" aria-label={`Time left ${formatTime(timeRemaining)}`}>
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="42" className="track" />
              <circle
                cx="50"
                cy="50"
                r="42"
                className="fill"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div>
              <Clock size={14} aria-hidden />
              <strong>{formatTime(timeRemaining)}</strong>
              <span>time left</span>
            </div>
          </div>

          <div className="tex-stats">
            <div>
              <span>Answered</span>
              <b>
                {answeredCount}
                <small>/{questions.length}</small>
              </b>
            </div>
            <div>
              <span>Progress</span>
              <b>{Math.round(progress)}%</b>
            </div>
          </div>

          <div className="tex-jump">
            <p className="tex-k">Jump to</p>
            <div className="tex-jump-grid" aria-label="Question navigation">
              {questions.map((q, idx) => {
                const answered = (answers[q.id] || "").trim() !== "";
                const active = idx === currentQuestionIndex;
                return (
                  <button
                    key={q.id}
                    ref={(el) => {
                      jumpButtonRefs.current[idx] = el;
                    }}
                    type="button"
                    title={`Question ${idx + 1}${answered ? " (answered)" : ""}`}
                    aria-current={active ? "step" : undefined}
                    onClick={() => setCurrentQuestionIndex(idx)}
                    className={cn(active && "on", !active && answered && "done")}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <p className="tex-legend">
              <span><i className="on" /> Current</span>
              <span><i className="done" /> Answered</span>
              <span><i /> Open</span>
            </p>
          </div>
        </aside>

        <section className="tex-card tex-stage">
          <div className="tex-stage-body">
            <span className="tex-hint">
              <i aria-hidden />
              {isMcqExam ? "Pick one answer" : "Type your answer"}
            </span>

            <h2 className="tex-question">{displayQuestionStem(currentQuestion, isMcqExam)}</h2>

            {getQuestionImageUrl(currentQuestion) && (
              <div className="tex-img">
                <img
                  src={getQuestionImageUrl(currentQuestion)!}
                  alt={`Question ${currentQuestionIndex + 1} illustration`}
                />
              </div>
            )}

            <div className="tex-answer">
              {isMcqExam ? (
                (currentQuestion?.options?.length ?? 0) >= 2 ? (
                  <div className="tex-options" role="radiogroup" aria-label="Answer choices">
                    {(currentQuestion?.options ?? []).map((opt, optIdx) => {
                      const selected = currentAnswer === opt.trim();
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={closed}
                          onClick={() => {
                            if (!currentQuestion) return;
                            setAnswers((prev) => ({ ...prev, [currentQuestion.id]: opt }));
                          }}
                          className={cn("tex-option", selected && "on")}
                        >
                          <span className="tex-letter">{OPTION_LETTERS[optIdx] ?? "?"}</span>
                          <span className="tex-option-text">{opt}</span>
                          {selected && <Check size={18} strokeWidth={3} className="tex-option-check" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="tex-alert">This question has no answer choices. Ask your instructor to fix the exam.</p>
                )
              ) : (
                <textarea
                  className="tex-textarea"
                  value={answers[currentQuestion?.id] || ""}
                  onChange={(e) => {
                    if (!currentQuestion) return;
                    if (closed) return;
                    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }));
                  }}
                  placeholder="Type your answer here..."
                  disabled={closed}
                  aria-label={`Answer for question ${currentQuestionIndex + 1}`}
                />
              )}
              {currentAnswer !== "" && (
                <span className="tex-saved">
                  <Check size={13} strokeWidth={3} aria-hidden />
                  {isMcqExam ? "Answer selected" : "Answer saved for this question"}
                </span>
              )}
            </div>
          </div>

          <footer className="tex-foot">
            <button
              type="button"
              className="tex-btn ghost"
              onClick={() => setCurrentQuestionIndex((i) => Math.max(0, i - 1))}
              disabled={currentQuestionIndex === 0}
            >
              <ChevronLeft size={16} aria-hidden />
              Previous
            </button>
            <div className="tex-foot-right">
              <button
                type="button"
                className="tex-btn ghost"
                onClick={() => {
                  if (!currentQuestion) return;
                  setAnswers((prev) => ({ ...prev, [currentQuestion.id]: "" }));
                }}
                disabled={!currentAnswer}
              >
                Clear
              </button>
              {currentQuestionIndex < questions.length - 1 ? (
                <button
                  type="button"
                  className="tex-btn lime"
                  onClick={() => setCurrentQuestionIndex((i) => Math.min(questions.length - 1, i + 1))}
                >
                  Next question
                  <ChevronRight size={16} aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  className="tex-btn lime"
                  onClick={() => setIsSubmitDialogOpen(true)}
                  disabled={closed}
                >
                  Submit exam
                </button>
              )}
            </div>
          </footer>
        </section>
      </main>

      {dialogs}
    </div>
  );
}
