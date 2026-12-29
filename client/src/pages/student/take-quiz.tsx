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
  ArrowRight,
  Clock,
  LogOut,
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
  const tries = scores.filter((s) => s.lessonId === lessonId); // oldest first
  const attemptsCompleted = tries.length;
  const lastTry = tries[tries.length - 1];
  const bestPercent = Math.max(0, ...tries.map((t) => t.percent));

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
  const startLabel = hasResume ? "Continue test" : isRetake ? `Start attempt ${currentAttemptNumber}` : "Start test";
  const previewSeconds = hasResume ? draft!.timeLeftSeconds : fullTimeLimitSeconds;
  const savedAnswers = hasResume ? draft!.selectedOptions.filter((o: number) => o !== -1).length : 0;
  const inTest = started && !submitted;

  return (
    <div className={cn("tex", inTest && "select-none")}>
      <header className="tex-bar">
        {brand(started ? "Secure exam mode" : course?.title || "MCQ assignment")}
        <p className="tex-bar-title">{started ? lesson.title : null}</p>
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
        <main className="tex-start">
          <section className="tex-card">
            <h1>{lesson.title}</h1>
            <p className="tex-lead">
              {hasResume
                ? "You stopped partway. Your answers and the time left are saved."
                : lastTry
                  ? `You have taken this test ${attemptsCompleted === 1 ? "once" : `${attemptsCompleted} times`}. ${
                      attemptsCompleted === 1 ? `You scored ${lastTry.percent}%.` : `Last score ${lastTry.percent}%, best ${bestPercent}%.`
                    }`
                  : "The time starts when you press the button."}
            </p>

            <dl className="tex-facts">
              <div>
                <dt>{hasResume ? "Answered" : "Questions"}</dt>
                <dd>{hasResume ? `${savedAnswers} of ${questionCount}` : questionCount}</dd>
              </div>
              <div>
                <dt>{hasResume ? "Time left" : "Time"}</dt>
                <dd>{hasResume ? formatTime(previewSeconds) : `${Math.round(previewSeconds / 60)} min`}</dd>
              </div>
              <div>
                <dt>Attempt</dt>
                <dd>{currentAttemptNumber}</dd>
              </div>
            </dl>

            <ul className="tex-notes">
              {isRetake ? <li>You start fresh: new timer, no answers filled in. Your old scores stay in Results.</li> : null}
              <li>If you leave this tab twice, the test is submitted.</li>
              <li>You can exit and continue later from the same place.</li>
              <li>Copy, paste and right-click are off during the test.</li>
            </ul>

            <button type="button" className="tex-btn lime wide" onClick={() => setStarted(true)} disabled={questionCount === 0}>
              {startLabel} <ArrowRight size={17} strokeWidth={2.4} aria-hidden />
            </button>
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
        <AlertDialogContent className="tex-dlg max-w-md gap-0 rounded-[28px] border border-ui-veil/[0.09] bg-ui-card p-7 font-[Manrope,system-ui,sans-serif] text-ui-ink shadow-[0_28px_80px_rgb(var(--c-shade)/0.55)]">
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
