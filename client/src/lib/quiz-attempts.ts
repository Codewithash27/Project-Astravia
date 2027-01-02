import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

export const QUIZ_SCORES_KEY = "/api/quiz-attempts/user";

export type QuizScoreRecord = {
  id: number;
  courseId: number;
  moduleId: number;
  lessonId: number;
  lessonTitle: string;
  courseTitle: string;
  attemptNumber: number;
  score: number;
  total: number;
  percent: number;
  completedAt: string;
};

export type QuizScoreGroup = {
  key: string;
  lessonId: number;
  lessonTitle: string;
  courseTitle: string;
  courseId: number;
  moduleId: number;
  attempts: QuizScoreRecord[]; // oldest → newest
  latest: QuizScoreRecord;
  bestPercent: number;
};

/** The signed-in student's quiz tries. Quizzes open in their own tab, so this one refreshes on focus. */
export function useQuizScores() {
  const { data, isLoading, isError, refetch } = useQuery<QuizScoreRecord[]>({
    queryKey: [QUIZ_SCORES_KEY],
    refetchOnWindowFocus: "always",
  });
  const scores = useMemo(() => data ?? [], [data]);
  const groups = useMemo(() => groupByQuiz(scores), [scores]);
  return { data, scores, groups, isLoading, isError, refetch };
}

/** Most recently taken quiz first. */
function groupByQuiz(scores: QuizScoreRecord[]): QuizScoreGroup[] {
  const map = new Map<number, QuizScoreRecord[]>();
  for (const r of scores) map.set(r.lessonId, [...(map.get(r.lessonId) ?? []), r]);
  return Array.from(map.values())
    .map((attempts) => {
      const latest = attempts[attempts.length - 1];
      const { courseId, moduleId, lessonId, lessonTitle, courseTitle } = latest;
      return {
        key: String(lessonId), courseId, moduleId, lessonId, lessonTitle, courseTitle,
        attempts, latest, bestPercent: Math.max(...attempts.map((a) => a.percent)),
      };
    })
    .sort((a, b) => b.latest.id - a.latest.id);
}
