import { useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import ExamView from "@/components/exams/exam-view";
import { Link } from "wouter";
import { examDate, examPhase } from "@shared/exam-window";
import { useNow } from "@/hooks/use-now";

export default function StudentTakeExam() {
  const [, params] = useRoute("/student/take-exam/:examId");
  const examId = Number(params?.examId);
  const now = useNow();

  const { data: exam, isLoading, error } = useQuery<any>({
    queryKey: [`/api/exams/${examId}`],
    enabled: Number.isFinite(examId) && examId > 0,
  });

  if (!Number.isFinite(examId) || examId <= 0) {
    return (
      <div className="tex tex-center">
        <h1 className="tex-state-title">
          Invalid exam link
        </h1>
        <p className="tex-muted">This exam link is not valid. Open it again from your exams list.</p>
        <Link href="/student/upcoming-exams" className="tex-btn lime">
          Back to exams
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="tex tex-center">
        <div className="tex-spinner" aria-label="Loading exam" />
        <p className="tex-muted">Loading exam…</p>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="tex tex-center">
        <h1 className="tex-state-title">
          Couldn&apos;t load this exam
        </h1>
        <p className="tex-muted">It may have been removed, or you may not have access to it.</p>
        <Link href="/student/upcoming-exams" className="tex-btn lime">
          Back to exams
        </Link>
      </div>
    );
  }

  if (exam.acceptingResponses !== false && examPhase(exam, now) === "soon") {
    return (
      <div className="tex tex-center">
        <h1 className="tex-state-title">This exam isn&apos;t open yet</h1>
        <p className="tex-muted">
          {exam.title} opens on {examDate(exam.opensAt)}. Keep this page open and it will start by itself.
        </p>
        <Link href="/student/upcoming-exams" className="tex-btn lime">
          Back to exams
        </Link>
      </div>
    );
  }

  return (
    <ExamView
      mode="page"
      exam={{
        id: exam.id,
        title: exam.title,
        description: exam.description,
        duration: exam.duration,
        acceptingResponses: exam.acceptingResponses,
        examType: exam.examType,
      }}
    />
  );
}
