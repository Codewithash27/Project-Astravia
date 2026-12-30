import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, RotateCcw, X } from "lucide-react";
import { Person } from "@/components/dashboard/person";
import { getCleanQuestionText, getQuestionImageUrl } from "@/components/exams/exam-view";
import { useToast } from "@/hooks/use-toast";
import { sanitizeMcqQuestionStem } from "@/lib/exam-mcq";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { normalizeExamType } from "@shared/grading";

export type ExamPaper = {
  id: number;
  userId: number;
  examId: number;
  completedAt: string | null;
  answers: Record<string, string> | null;
  feedback: string | null;
  reviewedAt: string | null;
  score: number | null;
  maxScore: number | null;
  user: { firstName: string; lastName: string; photo: string | null };
  exam: { title: string; examType: string | null };
  course: { id: number; thumbnail: string | null };
  /** How many questions the exam has. */
  questions: number;
  /** MCQ only: which answers were right, in the order of the questions. */
  right: boolean[] | null;
};

type Question = {
  id: number;
  text: string;
  imageUrl?: string | null;
  /** What a good written answer says, for the teacher only. */
  modelAnswer?: string | null;
  options?: string[] | null;
  correctOption?: number | null;
};

export const isMcq = (p: ExamPaper) => normalizeExamType(p.exam.examType) === "mcq";
export const studentOf = (p: ExamPaper) => `${p.user.firstName} ${p.user.lastName}`.trim();
/** Null until there are marks: written papers get them from a teacher. */
export const percentOf = (p: ExamPaper) => (p.completedAt && p.score != null && p.maxScore && (isMcq(p) || p.reviewedAt) ? Math.round((p.score / p.maxScore) * 100) : null);
export function handedIn(p: ExamPaper) {
  const date = new Date(p.completedAt!);
  const far = Date.now() - +date > 183 * 864e5;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: far ? "numeric" : undefined });
}

function Options({ question: q, answer }: { question: Question; answer: string }) {
  return (
    <ul className="gd-o">
      {q.options!.map((option, k) => {
        const right = k === q.correctOption;
        const picked = option.trim().toLowerCase() === answer.toLowerCase();
        return (
          <li key={k} className={cn(right ? "ok" : picked && "bad")}>
            {right ? <Check aria-hidden /> : picked ? <X aria-hidden /> : null}
            <span>{option}</span>
            {picked ? <em>Their answer</em> : right ? <em>Correct</em> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Marks({ paper, questions, onSaved, children }: { paper: ExamPaper; questions: Question[] | undefined; onSaved: () => void; children: ReactNode }) {
  const { toast } = useToast();
  const [marks, setMarks] = useState(paper.score?.toString() ?? "");
  const [outOf, setOutOf] = useState(paper.maxScore?.toString() ?? "");
  const [feedback, setFeedback] = useState(paper.feedback ?? "");
  const total = Number(outOf) || paper.questions * 10;
  const name = paper.user.firstName;

  const save = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/admin/exam-attempts/${paper.id}/grade`, { score: Number(marks), maxScore: total, feedback }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/exam-attempts"] });
      toast({ title: "Marks saved", description: `${name} can see ${marks} of ${total} in Results.` });
      onSaved();
    },
  });

  return (
    <form
      className="gd-mark"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="gd-m">
        <div className="gd-n">
          <input type="number" required min={0} max={total} step={1} value={marks} placeholder="0" aria-label="Marks" onChange={(e) => setMarks(e.target.value)} />
          <small>
            of
            <input type="number" required min={1} max={1000} step={1} value={outOf || total} aria-label="Out of" title="Change the total" onChange={(e) => setOutOf(e.target.value)} />
          </small>
        </div>
        <input
          type="range"
          min={0}
          max={total}
          value={Number(marks)}
          style={{ ["--at" as string]: `${Math.min(100, (Number(marks) / total) * 100)}%` }}
          aria-label="Marks slider"
          onChange={(e) => setMarks(e.target.value)}
        />
      </div>
      <textarea
        required
        value={feedback}
        placeholder={`Feedback for ${name}`}
        aria-label={`Feedback for ${name}`}
        onChange={(e) => setFeedback(e.target.value)}
        // Escape leaves the box; it must not close the paper and lose what was written.
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
      />
      <button type="submit" className="hm-btn" disabled={save.isPending || !questions}>
        {save.isPending ? "Saving..." : "Save marks"}
      </button>
      {children}
      {save.error ? <p className="frm-error" role="alert">{save.error.message}</p> : null}
    </form>
  );
}

/** One handed-in paper. MCQs are already marked, so they are only shown; written ones get their marks here. */
export function PaperView({ paper, onClose, onRetake }: { paper: ExamPaper; onClose: () => void; onRetake: () => void }) {
  const { data: questions, isError } = useQuery<Question[]>({ queryKey: [`/api/exams/${paper.examId}/questions`] });
  const mcq = isMcq(paper);
  const percent = percentOf(paper);
  const retake = (
    <button type="button" className="tp-mail" aria-label="Allow a retake" title="Allow a retake" onClick={onRetake}>
      <RotateCcw aria-hidden />
    </button>
  );

  return (
    <section className="hm-card gd-paper" aria-label={`Paper of ${studentOf(paper)}`}>
      <header className="gd-hd">
        <Person name={studentOf(paper)} photo={paper.user.photo} />
        <div>
          <h2>{studentOf(paper)}</h2>
          <p>{paper.exam.title}, {handedIn(paper)}</p>
        </div>
        <strong>{percent === null ? null : `${percent}%`}</strong>
        <button type="button" className="bt-x" aria-label="Close" title="Close" onClick={onClose}><X aria-hidden /></button>
      </header>
      <div className="gd-qs" tabIndex={0} role="region" aria-label="Answers">
        {isError ? <p>Could not load the questions. Close this and try again.</p> : null}
        {questions?.map((q, n) => {
          const answer = String(paper.answers?.[q.id] ?? "").trim();
          const image = getQuestionImageUrl(q);
          const options = mcq ? q.options ?? [] : [];
          const text = getCleanQuestionText(q.text);
          return (
            <article key={q.id} className="gd-q">
              <h3><i>{n + 1}</i><span>{mcq ? sanitizeMcqQuestionStem(text, options) : text}</span></h3>
              {image ? <img src={image} alt={`Diagram for question ${n + 1}`} /> : null}
              {options.length ? <Options question={q} answer={answer} /> : null}
              {options.length && answer ? null : (
                <div className="gd-w">
                  <p>{answer || "Not answered"}</p>
                  {!mcq && q.modelAnswer ? <p className="look"><b>What to look for</b>{q.modelAnswer}</p> : null}
                </div>
              )}
            </article>
          );
        })}
      </div>
      {mcq ? (
        <div className="gd-note">
          <p>{paper.score} of {paper.maxScore} right<small>MCQ, marked by itself</small></p>
          {retake}
        </div>
      ) : (
        <Marks paper={paper} questions={questions} onSaved={onClose}>{retake}</Marks>
      )}
    </section>
  );
}
