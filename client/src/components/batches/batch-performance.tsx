import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { cn } from "@/lib/utils";

type Member = {
  id: number;
  name: string;
  username: string;
  progress: number;
  quizzes: number;
  quizAverage: number | null;
  examAverage: number | null;
};

const mean = (list: (number | null)[]) => {
  const known = list.filter((n): n is number => n !== null);
  return known.length ? `${Math.round(known.reduce((a, b) => a + b, 0) / known.length)}%` : "None";
};

/** Progress, quiz and exam marks of everyone in the batch, over the batch's own courses. */
export function BatchPerformance({ batchId }: { batchId: number }) {
  const { data = [], isLoading, isError } = useQuery<Member[]>({
    queryKey: [`/api/admin/batches/${batchId}/performance`],
    staleTime: 0,
  });

  if (isLoading) return <DashSkeleton tall />;
  if (isError || data.length === 0) {
    return (
      <div className="lib-state res-state">
        <h2>{isError ? "Could not load performance" : "Nothing to show yet"}</h2>
        <p className="lib-state-sub">
          {isError ? "Refresh the page to try again." : "Enroll students first. Their progress and marks show here."}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="rpt-minis">
        <div className="rpt-mini lime">
          <span className="k">Course progress</span>
          <strong>{mean(data.map((m) => m.progress))}</strong>
        </div>
        <div className="rpt-mini violet">
          <span className="k">Quiz average</span>
          <strong>{mean(data.map((m) => m.quizAverage))}</strong>
        </div>
        <div className="rpt-mini cyan">
          <span className="k">Exam average</span>
          <strong>{mean(data.map((m) => m.examAverage))}</strong>
        </div>
      </div>

      <article className="dsh-card bat-table">
        <p className="bdt-note">Lowest progress first. Quizzes count each student's best try.</p>
        <div className="bdt-row perf head" role="row">
          <span>Student</span>
          <span>Progress</span>
          <span>Quizzes</span>
          <span>Exams</span>
        </div>
        {data.map((m, index) => (
          <div key={m.id} className="bdt-row perf" role="row">
            <Link href={`/admin/students/${m.id}`} className="bat-name">
              <span className={cn("bat-avatar", `t${index % 4}`)}>
                {m.name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
              </span>
              <span>
                <strong>{m.name}</strong>
                <small>@{m.username}</small>
              </span>
            </Link>
            <span className="bdt-meter">
              <span className="rpt-track" aria-hidden>
                <i style={{ width: `${m.progress}%` }} />
              </span>
              <b>{m.progress}%</b>
            </span>
            <span className="bdt-mark">
              <span className="bdt-k">Quizzes </span>
              {m.quizAverage === null ? (
                <span className="bdt-none">Not taken</span>
              ) : (
                <>
                  <b>{m.quizAverage}%</b>
                  <small>
                    {m.quizzes} {m.quizzes === 1 ? "quiz" : "quizzes"}
                  </small>
                </>
              )}
            </span>
            <span className="bdt-mark">
              <span className="bdt-k">Exams </span>
              {m.examAverage === null ? <span className="bdt-none">No marks</span> : <b>{m.examAverage}%</b>}
            </span>
          </div>
        ))}
      </article>
    </>
  );
}
