import { useState, useEffect, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Check, ChevronLeft, ChevronRight, X, Award, Clock, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

type QuizQuestion = {
  id: number;
  text: string;
  options: {
    id: number;
    text: string;
    isCorrect: boolean;
  }[];
};

type QuizData = {
  questions: QuizQuestion[];
};

export type QuizProgressSnapshot = {
  selectedOptions: number[];
  currentQuestionIndex: number;
  timeLeftSeconds: number;
};

interface QuizComponentProps {
  quizData: QuizData | string;
  onComplete?: (score: number, totalQuestions: number, selectedOptions: number[]) => void;
  mode?: "inline" | "secure";
  timeLimitSeconds?: number;
  allowRetry?: boolean;
  title?: string;
  forceSubmitSignal?: number;
  initialSelectedOptions?: number[];
  initialQuestionIndex?: number;
  onProgressChange?: (snapshot: QuizProgressSnapshot) => void;
  /** Current attempt number (1 = first). Shown from 2 onward. */
  attemptNumber?: number;
  /** Called when student chooses Retake after submit */
  onRetake?: () => void;
}

function formatTime(seconds: number) {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export default function QuizComponent({
  quizData,
  onComplete,
  mode = "inline",
  timeLimitSeconds,
  allowRetry = true,
  title,
  forceSubmitSignal = 0,
  initialSelectedOptions,
  initialQuestionIndex = 0,
  onProgressChange,
  attemptNumber = 1,
  onRetake,
}: QuizComponentProps) {
  const parsedQuizData: QuizData =
    typeof quizData === "string" ? JSON.parse(quizData) : (quizData as QuizData);

  const questions = parsedQuizData.questions || [];
  const questionCount = questions.length;

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(() =>
    Math.min(Math.max(0, initialQuestionIndex), Math.max(0, questionCount - 1))
  );
  const [selectedOptions, setSelectedOptions] = useState<number[]>(() => {
    if (initialSelectedOptions && initialSelectedOptions.length === questionCount) {
      return [...initialSelectedOptions];
    }
    return new Array(questionCount).fill(-1);
  });
  const [showResults, setShowResults] = useState(false);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(() =>
    timeLimitSeconds && timeLimitSeconds > 0 ? timeLimitSeconds : 0
  );

  const completedRef = useRef(false);
  const selectedOptionsRef = useRef(selectedOptions);
  const questionIndexRef = useRef(currentQuestionIndex);
  const timeLeftRef = useRef(timeLeft);
  const lastForceSignal = useRef(0);
  const initializedRef = useRef(false);

  const isSecure = mode === "secure";
  const currentQuestion = questions[currentQuestionIndex];
  const progress =
    questionCount > 0 ? ((currentQuestionIndex + 1) / questionCount) * 100 : 0;

  useEffect(() => {
    selectedOptionsRef.current = selectedOptions;
  }, [selectedOptions]);

  useEffect(() => {
    questionIndexRef.current = currentQuestionIndex;
  }, [currentQuestionIndex]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  // Sync initial props once when secure resume loads
  useEffect(() => {
    if (initializedRef.current) return;
    if (questionCount === 0) return;
    initializedRef.current = true;
    if (initialSelectedOptions && initialSelectedOptions.length === questionCount) {
      setSelectedOptions([...initialSelectedOptions]);
    } else {
      setSelectedOptions(new Array(questionCount).fill(-1));
    }
    setCurrentQuestionIndex(
      Math.min(Math.max(0, initialQuestionIndex), Math.max(0, questionCount - 1))
    );
    if (timeLimitSeconds && timeLimitSeconds > 0) {
      setTimeLeft(timeLimitSeconds);
    }
  }, [questionCount, initialSelectedOptions, initialQuestionIndex, timeLimitSeconds]);

  const emitProgress = useCallback(() => {
    onProgressChange?.({
      selectedOptions: [...selectedOptionsRef.current],
      currentQuestionIndex: questionIndexRef.current,
      timeLeftSeconds: timeLeftRef.current,
    });
  }, [onProgressChange]);

  const finishQuiz = useCallback(
    (options: number[]) => {
      if (completedRef.current) return;
      completedRef.current = true;

      let correctAnswers = 0;
      questions.forEach((question, index) => {
        const selectedOptionId = options[index];
        const selectedOption = question.options.find((opt) => opt.id === selectedOptionId);
        if (selectedOption?.isCorrect) {
          correctAnswers++;
        }
      });

      setScore(correctAnswers);
      setShowResults(true);
      onComplete?.(correctAnswers, questions.length, options);
    },
    [questions, onComplete]
  );

  // Timer countdown (secure mode)
  useEffect(() => {
    if (!isSecure || !timeLimitSeconds || showResults || completedRef.current) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          finishQuiz(selectedOptionsRef.current);
          return 0;
        }
        const next = prev - 1;
        timeLeftRef.current = next;
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isSecure, timeLimitSeconds, showResults, finishQuiz]);

  // Autosave progress every 5s while in secure mode
  useEffect(() => {
    if (!isSecure || showResults || !onProgressChange) return;
    emitProgress();
    const id = setInterval(emitProgress, 5000);
    return () => clearInterval(id);
  }, [isSecure, showResults, onProgressChange, emitProgress, selectedOptions, currentQuestionIndex]);

  // External force submit
  useEffect(() => {
    if (
      forceSubmitSignal > 0 &&
      forceSubmitSignal !== lastForceSignal.current &&
      !showResults
    ) {
      lastForceSignal.current = forceSubmitSignal;
      finishQuiz(selectedOptionsRef.current);
    }
  }, [forceSubmitSignal, showResults, finishQuiz]);

  const handleOptionSelect = (optionId: number) => {
    if (showResults || completedRef.current) return;
    const next = [...selectedOptions];
    next[currentQuestionIndex] = optionId;
    setSelectedOptions(next);
    selectedOptionsRef.current = next;
    emitProgress();
  };

  const isOptionSelected = (optionId: number) =>
    selectedOptions[currentQuestionIndex] === optionId;

  const handleNextQuestion = () => {
    if (currentQuestionIndex < questions.length - 1) {
      const nextIdx = currentQuestionIndex + 1;
      setCurrentQuestionIndex(nextIdx);
      questionIndexRef.current = nextIdx;
      emitProgress();
    } else {
      finishQuiz(selectedOptions);
    }
  };

  const handlePreviousQuestion = () => {
    if (currentQuestionIndex > 0) {
      const nextIdx = currentQuestionIndex - 1;
      setCurrentQuestionIndex(nextIdx);
      questionIndexRef.current = nextIdx;
      emitProgress();
    }
  };

  const hasSelectedOption = selectedOptions[currentQuestionIndex] !== -1;

  const getQuestionResult = (questionIndex: number) => {
    const question = questions[questionIndex];
    const selectedOptionId = selectedOptions[questionIndex];
    const selectedOption = question.options.find((opt) => opt.id === selectedOptionId);
    return selectedOption?.isCorrect;
  };

  const handleRetry = () => {
    if (!allowRetry) return;
    completedRef.current = false;
    setCurrentQuestionIndex(0);
    setSelectedOptions(new Array(questions.length).fill(-1));
    setShowResults(false);
    setScore(0);
    if (timeLimitSeconds) setTimeLeft(timeLimitSeconds);
  };

  if (!questions || questions.length === 0) {
    return (
      <div className="rounded-xl border border-warm-border bg-white p-8 text-center text-sm text-muted-foreground">
        No questions available for this quiz.
      </div>
    );
  }

  const timerUrgent = isSecure && timeLeft > 0 && timeLeft <= 60;
  const answeredCount = selectedOptions.filter((o) => o !== -1).length;

  // ——— Secure test: dark-lime arena (shares .tex-* styles with Take Exam) ———
  if (isSecure && !showResults) {
    const totalSec = timeLimitSeconds && timeLimitSeconds > 0 ? timeLimitSeconds : 1;
    const timePct = Math.min(100, Math.max(0, (timeLeft / totalSec) * 100));
    const circumference = 2 * Math.PI * 42;
    const dashOffset = circumference * (1 - timePct / 100);
    const isLast = currentQuestionIndex === questions.length - 1;

    return (
      <main className="tex-arena select-none">
        <aside className="tex-card tex-rail">
          <div>
            <p className="tex-k">{title || "MCQ test"}</p>
            <p className="tex-qnum">
              Question {currentQuestionIndex + 1}
              <small> / {questions.length}</small>
            </p>
            {attemptNumber >= 2 && <span className="tex-attempt">Attempt {attemptNumber}</span>}
          </div>

          {timeLimitSeconds != null && timeLimitSeconds > 0 && (
            <div className={cn("tex-timer", timerUrgent && "urgent")} role="timer" aria-label={`Time left ${formatTime(timeLeft)}`}>
              <svg viewBox="0 0 100 100" aria-hidden>
                <circle cx="50" cy="50" r="42" className="track" />
                <circle cx="50" cy="50" r="42" className="fill" strokeDasharray={circumference} strokeDashoffset={dashOffset} />
              </svg>
              <div>
                <Clock size={14} aria-hidden />
                <strong>{formatTime(timeLeft)}</strong>
                <span>time left</span>
              </div>
            </div>
          )}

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
              {questions.map((_, idx) => {
                const answered = selectedOptions[idx] !== -1;
                const active = idx === currentQuestionIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    title={`Question ${idx + 1}${answered ? " (answered)" : ""}`}
                    aria-current={active ? "step" : undefined}
                    onClick={() => {
                      setCurrentQuestionIndex(idx);
                      questionIndexRef.current = idx;
                      emitProgress();
                    }}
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
              Pick one answer
            </span>
            <h2 className="tex-question">{currentQuestion.text}</h2>

            <div className="tex-answer">
              <div className="tex-options" role="radiogroup" aria-label="Answer choices">
                {currentQuestion.options.map((option, optIndex) => {
                  const selected = isOptionSelected(option.id);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleOptionSelect(option.id)}
                      className={cn("tex-option", selected && "on")}
                    >
                      <span className="tex-letter">{String.fromCharCode(65 + optIndex)}</span>
                      <span className="tex-option-text">{option.text}</span>
                      {selected && <Check size={18} strokeWidth={3} className="tex-option-check" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              {hasSelectedOption && (
                <span className="tex-saved">
                  <Check size={13} strokeWidth={3} aria-hidden />
                  Answer selected
                </span>
              )}
            </div>
          </div>

          <footer className="tex-foot">
            <button
              type="button"
              className="tex-btn ghost"
              onClick={handlePreviousQuestion}
              disabled={currentQuestionIndex === 0}
            >
              <ChevronLeft size={16} aria-hidden />
              Previous
            </button>
            <button type="button" className="tex-btn lime" onClick={handleNextQuestion} disabled={!hasSelectedOption}>
              {isLast ? "Submit test" : "Next question"}
              {!isLast && <ChevronRight size={16} aria-hidden />}
            </button>
          </footer>
        </section>
      </main>
    );
  }

  // ——— Secure results ———
  if (isSecure && showResults) {
    const percent = Math.round((score / questions.length) * 100);
    const tone = percent >= 80 ? "good" : percent >= 60 ? "mid" : "low";
    const stroke = tone === "good" ? "#d4ff3f" : tone === "mid" ? "#ffb547" : "#ff8fa6";
    const r = 42;
    const c = 2 * Math.PI * r;
    return (
      <main className="tex-result">
        <section className="tex-card tex-score">
          <div className="tex-ring" style={{ width: 168, height: 168 }} role="img" aria-label={`Score ${percent}%`}>
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="9" />
              <circle
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={stroke}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={c * (1 - percent / 100)}
              />
            </svg>
            <strong style={{ fontSize: 44 }}>{percent}%</strong>
          </div>
          <div className="tex-score-copy">
            <p className="tex-k">
              Test submitted · {attemptNumber <= 1 ? "First attempt" : `Attempt ${attemptNumber}`}
            </p>
            <h1>{title || "MCQ test"}</h1>
            <p className={cn("tex-cheer", tone)}>
              <Award size={18} aria-hidden />
              {tone === "good" ? "Excellent work!" : tone === "mid" ? "Good effort — keep going." : "Keep practising — you'll get there."}
            </p>
            <div className="tex-score-stats">
              <div>
                <b>
                  {score}
                  <small>/{questions.length}</small>
                </b>
                <span>Correct answers</span>
              </div>
              <div>
                <b>{percent}%</b>
                <span>Overall score</span>
              </div>
              <div>
                <b>{questions.length - score}</b>
                <span>To review</span>
              </div>
            </div>
          </div>
        </section>

        <section className="tex-card tex-review">
          <div className="tex-review-head">
            <Award size={16} aria-hidden />
            <h2>
              Question review
            </h2>
          </div>
          <ul>
            {questions.map((question, index) => {
              const isCorrect = getQuestionResult(index);
              return (
                <li key={question.id} className={isCorrect ? "ok" : "bad"}>
                  <span className="tex-review-mark" aria-hidden>
                    {isCorrect ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}
                  </span>
                  <div>
                    <p>
                      Q{index + 1}. {question.text}
                    </p>
                    <span>
                      Your answer:{" "}
                      <b>{question.options.find((o) => o.id === selectedOptions[index])?.text || "Not answered"}</b>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="tex-result-actions">
          <button
            type="button"
            className="tex-btn ghost"
            onClick={() => {
              try {
                window.close();
              } catch {
                /* ignore */
              }
            }}
          >
            Close tab
          </button>
          {onRetake && (
            <button type="button" className="tex-btn lime" onClick={onRetake}>
              <RotateCcw size={15} strokeWidth={2.4} aria-hidden />
              Retake test
              <small>(attempt {attemptNumber + 1})</small>
            </button>
          )}
        </div>
      </main>
    );
  }

  // ——— Inline (non-secure) layout ———
  return (
    <Card className="w-full border-warm-border bg-white/95 shadow-lg">
      {!showResults ? (
        <>
          <CardHeader>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-muted-foreground">
                Question {currentQuestionIndex + 1} of {questions.length}
              </span>
              <span className="text-sm font-medium">{Math.round(progress)}%</span>
            </div>
            <Progress value={progress} className="h-2" />
            <CardTitle className="mt-4 text-lg">{currentQuestion.text}</CardTitle>
          </CardHeader>

          <CardContent>
            <RadioGroup
              value={selectedOptions[currentQuestionIndex]?.toString()}
              className="space-y-2"
            >
              {currentQuestion.options.map((option) => (
                <div
                  key={option.id}
                  className={cn(
                    "flex items-center space-x-2 rounded-lg border p-3 cursor-pointer transition-colors",
                    isOptionSelected(option.id)
                      ? "border-primary bg-primary/5"
                      : "hover:bg-gray-50"
                  )}
                  onClick={() => handleOptionSelect(option.id)}
                >
                  <RadioGroupItem
                    value={option.id.toString()}
                    id={`option-${option.id}`}
                    checked={isOptionSelected(option.id)}
                  />
                  <Label htmlFor={`option-${option.id}`} className="flex-grow cursor-pointer text-sm">
                    {option.text}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </CardContent>

          <CardFooter className="flex justify-between border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePreviousQuestion}
              disabled={currentQuestionIndex === 0}
            >
              Previous
            </Button>
            <Button size="sm" onClick={handleNextQuestion} disabled={!hasSelectedOption}>
              {currentQuestionIndex === questions.length - 1 ? "Finish Quiz" : "Next"}
            </Button>
          </CardFooter>
        </>
      ) : (
        <>
          <CardHeader className="text-center">
            <CardTitle className="text-xl">Quiz Results</CardTitle>
            <div className="mt-2 flex justify-center">
              <Award className="h-10 w-10 text-yellow-500" />
            </div>
            <div className="mt-2 text-center">
              <p className="text-2xl font-bold">
                {score} / {questions.length}
              </p>
              <p className="text-muted-foreground text-sm">
                {Math.round((score / questions.length) * 100)}% Score
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <Progress value={(score / questions.length) * 100} className="h-2 mb-4" />
            <div className="space-y-2">
              {questions.map((question, index) => {
                const isCorrect = getQuestionResult(index);
                return (
                  <div
                    key={question.id}
                    className={cn(
                      "p-2.5 rounded-lg border text-sm",
                      isCorrect ? "bg-green-50 border-green-100" : "bg-red-50 border-red-100"
                    )}
                  >
                    <div className="flex items-start gap-2">
                      {isCorrect ? (
                        <Check className="h-4 w-4 text-green-600 mt-0.5" />
                      ) : (
                        <X className="h-4 w-4 text-red-600 mt-0.5" />
                      )}
                      <div>
                        <p className="font-medium">{question.text}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Your answer:{" "}
                          {question.options.find((o) => o.id === selectedOptions[index])?.text ||
                            "Not answered"}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
          {allowRetry && (
            <CardFooter className="flex justify-center border-t pt-4">
              <Button size="sm" onClick={handleRetry}>
                Retry Quiz
              </Button>
            </CardFooter>
          )}
        </>
      )}
    </Card>
  );
}
