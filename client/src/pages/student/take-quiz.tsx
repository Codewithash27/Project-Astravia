import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import QuizComponent, {
  type QuizProgressSnapshot,
} from "@/components/courses/quiz-component";
import {
  clearQuizDraft,
  loadQuizDraft,
  saveQuizDraft,
  type QuizDraft,
} from "@/lib/quiz-draft";
import { QUIZ_SCORES_KEY, useQuizScores } from "@/lib/quiz-attempts";
import { ToastAction } from "@/components/ui/toast";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  LogOut,
  Play,
  RotateCcw,
  Shield,
} from "lucide-react";
import { BrandMark, BrandWordmark } from "@/components/brand/BrandMark";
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
import { parseLessonQuizData } from "@shared/course-quiz-data";

type Lesson = {
  id: number;
  title: string;
  contentType: string;
  duration?: number | null;
  quizData?: any;
  description?: string;
};

function formatTime(seconds: number) {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export default function StudentTakeQuiz() {
  const params = useParams<{ courseId: string; moduleId: string; lessonId: string }>();
  const courseId = parseInt(params.courseId || "0", 10);
  const moduleId = parseInt(params.moduleId || "0", 10);
  const lessonId = parseInt(params.lessonId || "0", 10);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [started, setStarted] = useState(false);
  const [forceSubmitSignal, setForceSubmitSignal] = useState(0);
  const [violations, setViolations] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [draft, setDraft] = useState<QuizDraft | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const [attemptSession, setAttemptSession] = useState(0);
  const [justSubmittedAttempt, setJustSubmittedAttempt] = useState(0);

  const latestProgress = useRef<QuizProgressSnapshot | null>(null);

  const { scores, isLoading: loadingScores } = useQuizScores();
  const attemptsCompleted = scores.filter((s) => s.lessonId === lessonId).length;

  const { data: lessons = [], isLoading: loadingLessons } = useQuery<Lesson[]>({
    queryKey: [`/api/modules/${moduleId}/lessons`],
    enabled: !!moduleId,
  });

  const { data: course } = useQuery<{ title?: string }>({
    queryKey: [`/api/courses/${courseId}`],
    enabled: !!courseId,
  });

  const lesson = useMemo(
    () => (lessons as Lesson[]).find((l) => l.id === lessonId),
    [lessons, lessonId]
  );

  const quizPayload = useMemo(
    () => (lesson ? parseLessonQuizData(lesson) : null),
    [lesson]
  );

  const questionCount = quizPayload?.questions?.length ?? 0;

  const fullTimeLimitSeconds = useMemo(() => {
    const minutes = lesson?.duration && lesson.duration > 0 ? lesson.duration : 15;
    return minutes * 60;
  }, [lesson]);

  // Load the saved draft once ids are ready
  useEffect(() => {
    if (!courseId || !moduleId || !lessonId) return;
    const existing = loadQuizDraft(courseId, moduleId, lessonId);
    setDraft(existing);
    if (existing) {
      setViolations(existing.violations || 0);
    }
    setDraftChecked(true);
  }, [courseId, moduleId, lessonId]);

  /** Current run number: completed + 1 (show label only when ≥ 2) */
  const currentAttemptNumber = attemptsCompleted + 1;
  const activeTimeLimit = draft?.timeLeftSeconds ?? fullTimeLimitSeconds;

  /** Saves the try, then marks the lesson done. The draft stays until both are safe on the server. */
  const saveMutation = useMutation({
    mutationFn: async (submit: { answers: number[]; submitKey: string }) => {
      const res = await apiRequest("POST", "/api/quiz-attempts", { lessonId, ...submit });
      const saved: { score: number; total: number; percent: number; attemptNumber: number } = await res.json();
      await apiRequest("POST", "/api/lesson-progress", { lessonId, moduleId, courseId, completed: true });
      return saved;
    },
    onSuccess: ({ score, total, percent, attemptNumber }) => {
      clearQuizDraft(courseId, moduleId, lessonId);
      queryClient.invalidateQueries({ queryKey: [QUIZ_SCORES_KEY] });
      queryClient.invalidateQueries({ queryKey: ["/api/enrollments/user"] });
      queryClient.invalidateQueries({ queryKey: [`/api/course-progress/${courseId}`] });
      toast({
        title: "Test submitted",
        description:
          attemptNumber === 1
            ? `You scored ${score}/${total} (${percent}%).`
            : `Attempt ${attemptNumber}: you scored ${score}/${total} (${percent}%).`,
      });
    },
    onError: (error: Error, submit) =>
      toast({
        title: "Your score is not saved yet",
        description:
          error instanceof TypeError
            ? "There is no connection right now. Keep this page open and try again."
            : error.message,
        variant: "destructive",
        duration: Infinity,
        action: (
          <ToastAction altText="Try saving again" onClick={() => saveMutation.mutate(submit)}>
            Try again
          </ToastAction>
        ),
      }),
  });

  const persistProgress = useCallback(
    (snapshot: QuizProgressSnapshot, violationCount = violations) => {
      latestProgress.current = snapshot;
      if (snapshot.timeLeftSeconds <= 0) return;
      saveQuizDraft(courseId, moduleId, lessonId, {
        selectedOptions: snapshot.selectedOptions,
        currentQuestionIndex: snapshot.currentQuestionIndex,
        timeLeftSeconds: snapshot.timeLeftSeconds,
        violations: violationCount,
      });
      setDraft({
        ...snapshot,
        violations: violationCount,
        savedAt: Date.now(),
      });
    },
    [courseId, moduleId, lessonId, violations]
  );

  const markTaken = useCallback(
    (_score: number, _total: number, answers: number[]) => {
      if (submitted) return;
      setSubmitted(true);
      setDraft(null);
      setJustSubmittedAttempt(attemptsCompleted + 1);
      saveMutation.mutate({ answers, submitKey: `${Date.now()}-${Math.random().toString(36).slice(2)}` });
    },
    [submitted, attemptsCompleted, saveMutation]
  );

  const handleRetake = useCallback(() => {
    clearQuizDraft(courseId, moduleId, lessonId);
    setDraft(null);
    setViolations(0);
    setSubmitted(false);
    setForceSubmitSignal(0);
    setJustSubmittedAttempt(0);
    latestProgress.current = null;
    setAttemptSession((s) => s + 1);
    setStarted(true);
  }, [courseId, moduleId, lessonId]);

  const leaveTest = useCallback(() => {
    const snap = latestProgress.current;
    if (snap && snap.timeLeftSeconds > 0) {
      persistProgress(snap, violations);
      toast({
        title: "Progress saved",
        description: `You can continue later with ${formatTime(snap.timeLeftSeconds)} remaining and your answers restored.`,
      });
    }
    const courseUrl = `/student/my-courses/${courseId}`;
    // Prefer navigating back in this tab; also try close if opened via window.open
    setLocation(courseUrl);
    window.setTimeout(() => {
      try {
        window.close();
      } catch {
        /* ignore */
      }
    }, 100);
  }, [persistProgress, violations, toast, courseId, setLocation]);

  // Anti-cheat while test is in progress
  useEffect(() => {
    if (!started || submitted) return;

    const blockEvent = (e: Event) => {
      e.preventDefault();
      return false;
    };

    const onVisibility = () => {
      if (!document.hidden) return;
      setViolations((v) => {
        const next = v + 1;
        if (latestProgress.current) {
          persistProgress(latestProgress.current, next);
        }
        if (next === 1) {
          queueMicrotask(() => {
            toast({
              title: "Warning: tab switch detected",
              description: "Leaving this tab again will auto-submit your test.",
              variant: "destructive",
            });
          });
        } else if (next === 2) {
          queueMicrotask(() => {
            toast({
              title: "Test auto-submitted",
              description: "You left the tab again. Your answers have been submitted.",
              variant: "destructive",
            });
            setForceSubmitSignal((s) => s + 1);
          });
        }
        return next;
      });
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (latestProgress.current) {
        persistProgress(latestProgress.current, violations);
      }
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
  }, [started, submitted, toast, persistProgress, violations]);

  const courseHref = `/student/my-courses/${courseId}`;

  const brand = (subtitle: string) => (
    <div className="tex-brand">
      <BrandMark size="sm" />
      <div>
        <strong>
          <BrandWordmark />
        </strong>
        <span>{subtitle}</span>
      </div>
    </div>
  );

  if (loadingLessons || loadingScores || !draftChecked) {
    return (
      <div className="tex tex-center">
        <div className="tex-spinner" aria-label="Loading quiz" />
        <p className="tex-muted">Loading quiz…</p>
      </div>
    );
  }

  if (!lesson || lesson.contentType !== "quiz") {
    return (
      <div className="tex tex-center">
        <h1 className="tex-state-title">
          Quiz not found
        </h1>
        <p className="tex-muted">This MCQ assignment could not be loaded. Go back to the course and try again.</p>
        <Link href={courseHref} className="tex-btn lime">
          Back to course
        </Link>
      </div>
    );
  }

  const hasResume = !!draft && draft.timeLeftSeconds > 0;
  const isRetake = !hasResume && attemptsCompleted > 0;
  const startLabel = hasResume ? "Continue test" : isRetake ? "Retake test" : "Start test";
  const previewSeconds = hasResume ? draft!.timeLeftSeconds : fullTimeLimitSeconds;
  const previewPct = Math.min(100, Math.max(0, (previewSeconds / Math.max(1, fullTimeLimitSeconds)) * 100));
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference * (1 - previewPct / 100);
  const savedAnswers = hasResume ? draft!.selectedOptions.filter((o: number) => o !== -1).length : 0;
  const inTest = started && !submitted;

  return (
    <div className={cn("tex", inTest && "select-none")}>
      <header className="tex-bar">
        {brand(started ? "Secure exam mode" : course?.title || "MCQ assignment")}
        <p className="tex-bar-title">{lesson.title}</p>
        <div className="tex-bar-side">
          {inTest && violations > 0 && (
            <span className="tex-warn">
              <AlertTriangle size={13} aria-hidden />
              {violations} warning{violations > 1 ? "s" : ""}
            </span>
          )}
          {inTest ? (
            <button type="button" className="tex-btn ghost sm" onClick={() => setExitOpen(true)}>
              <LogOut size={14} aria-hidden />
              Exit
            </button>
          ) : (
            <Link href={courseHref} className="tex-btn ghost sm">
              <ArrowLeft size={14} aria-hidden />
              Back
            </Link>
          )}
        </div>
      </header>

      {!started ? (
        <main className="tex-arena">
          <aside className="tex-card tex-rail">
            <div>
              <p className="tex-k">{hasResume ? "Resume attempt" : isRetake ? "Ready to retake" : "Ready to begin"}</p>
              <p className="tex-qnum tex-intro-title">{lesson.title}</p>
              {currentAttemptNumber >= 2 && <span className="tex-attempt">Attempt {currentAttemptNumber}</span>}
            </div>

            <div className="tex-timer" aria-label={`Time ${formatTime(previewSeconds)}`}>
              <svg viewBox="0 0 100 100" aria-hidden>
                <circle cx="50" cy="50" r="42" className="track" />
                <circle cx="50" cy="50" r="42" className="fill" strokeDasharray={circumference} strokeDashoffset={dashOffset} />
              </svg>
              <div>
                <Clock size={14} aria-hidden />
                <strong>{formatTime(previewSeconds)}</strong>
                <span>{hasResume ? "time left" : "time limit"}</span>
              </div>
            </div>

            <div className="tex-stats">
              <div>
                <span>Questions</span>
                <b>{questionCount}</b>
              </div>
              <div>
                <span>Saved</span>
                <b>
                  {savedAnswers}
                  <small>/{questionCount}</small>
                </b>
              </div>
              <div className="span-2">
                <span>Status</span>
                <b className="sm">
                  {hasResume ? "In progress" : isRetake ? `Attempted (${attemptsCompleted})` : "Not started"}
                </b>
              </div>
            </div>
          </aside>

          <section className="tex-card tex-stage">
            <div className="tex-stage-body">
              <span className={cn("tex-hint", hasResume && "amber", isRetake && "violet")}>
                <i aria-hidden />
                {hasResume ? "Saved attempt ready" : isRetake ? "Retake available" : "Secure MCQ assignment"}
              </span>

              <h2 className="tex-question">
                {hasResume ? (
                  <>
                    Pick up where you <i className="tex-accent">left off</i>
                  </>
                ) : isRetake ? (
                  <>
                    Ready for another <i className="tex-accent">attempt</i>
                  </>
                ) : (
                  <>
                    Before you <i className="tex-accent">start</i> the test
                  </>
                )}
              </h2>
              <p className="tex-lead">
                {hasResume
                  ? "Your answers and remaining time are restored. Continue when you're ready."
                  : isRetake
                    ? `You've completed ${attemptsCompleted} attempt${attemptsCompleted === 1 ? "" : "s"}. Starting again resets the timer and clears answers.`
                    : "The timer starts when you click Start test. You can exit anytime to save progress."}
              </p>

              <ul className="tex-rules">
                {[
                  "Copy, paste, and right-click are disabled",
                  "Leaving the tab twice auto-submits",
                  "Exit saves answers and remaining time",
                  "You can retake after submitting",
                ].map((rule) => (
                  <li key={rule}>
                    <span aria-hidden>
                      <Shield size={14} strokeWidth={2.4} />
                    </span>
                    {rule}
                  </li>
                ))}
              </ul>
            </div>

            <footer className="tex-foot">
              <Link href={courseHref} className="tex-btn ghost">
                Back to course
              </Link>
              <button
                type="button"
                className="tex-btn lime"
                onClick={() => setStarted(true)}
                disabled={questionCount === 0}
              >
                {isRetake && !hasResume ? <RotateCcw size={15} strokeWidth={2.4} aria-hidden /> : <Play size={15} strokeWidth={2.4} aria-hidden />}
                {startLabel}
                {isRetake && !hasResume && currentAttemptNumber >= 2 && <small>({currentAttemptNumber})</small>}
              </button>
            </footer>
          </section>
        </main>
      ) : (
        <QuizComponent
          key={attemptSession}
          quizData={quizPayload ?? { questions: [] }}
          mode="secure"
          title={lesson.title}
          timeLimitSeconds={submitted ? fullTimeLimitSeconds : activeTimeLimit}
          allowRetry={false}
          forceSubmitSignal={forceSubmitSignal}
          initialSelectedOptions={submitted ? undefined : draft?.selectedOptions}
          initialQuestionIndex={submitted ? 0 : draft?.currentQuestionIndex ?? 0}
          onProgressChange={persistProgress}
          onComplete={markTaken}
          attemptNumber={justSubmittedAttempt > 0 ? justSubmittedAttempt : currentAttemptNumber}
          onRetake={handleRetake}
        />
      )}

      <AlertDialog open={exitOpen} onOpenChange={setExitOpen}>
        <AlertDialogContent className="tex-dlg max-w-md gap-0 rounded-[28px] border border-white/[0.09] bg-[#0f0f18] p-7 font-[Manrope,system-ui,sans-serif] text-[#F3F2FA] shadow-[0_28px_80px_rgba(0,0,0,0.55)]">
          <AlertDialogHeader className="space-y-2 text-left">
            <AlertDialogTitle className="tex-dlg-title">
              Exit the test?
            </AlertDialogTitle>
            <AlertDialogDescription className="tex-dlg-text space-y-2">
              <span className="block">
                Your answers and remaining time will be saved. When you return, you can continue from where you
                left off with the same timer.
              </span>
              {latestProgress.current && (
                <span className="tex-dlg-time">
                  <Clock size={14} aria-hidden />
                  Time left: {formatTime(latestProgress.current.timeLeftSeconds)}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="tex-dlg-actions">
            <AlertDialogCancel className="tex-btn ghost">Stay in test</AlertDialogCancel>
            <AlertDialogAction className="tex-btn rose" onClick={leaveTest}>
              Yes, exit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
