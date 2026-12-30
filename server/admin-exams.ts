/** What the admin's Exams and Grading pages list: every exam with who can take it and how they did, and every paper handed in. */
import type { Express } from "express";
import { and, asc, desc, eq } from "drizzle-orm";
import { courses, enrollments, examAttempts, exams, questions, users } from "@shared/schema";
import { db } from "./db";
import { gradeMcqAnswers } from "./exam-mcq-utils";
import { requireAdmin } from "./guards";

type Student = { id: number; name: string; photo: string | null; state: "none" | "started" | "waiting" | "marked"; score: number | null; of: number | null };

async function adminExams(tenantId: number) {
  const person = { id: users.id, firstName: users.firstName, lastName: users.lastName, photo: users.profilePhoto };
  const student = and(eq(users.tenantId, tenantId), eq(users.role, "student"));
  const [list, titles, enrolled, attempts] = await Promise.all([
    db.select().from(exams).where(eq(exams.tenantId, tenantId)).orderBy(asc(exams.id)),
    db.select({ id: courses.id, title: courses.title, thumbnail: courses.thumbnail }).from(courses).where(eq(courses.tenantId, tenantId)),
    db.select({ courseId: enrollments.courseId, ...person }).from(enrollments).innerJoin(users, and(eq(users.id, enrollments.userId), student)).orderBy(asc(users.firstName), asc(users.id)),
    db
      .select({
        examId: examAttempts.examId, completedAt: examAttempts.completedAt, reviewedAt: examAttempts.reviewedAt, score: examAttempts.score, of: examAttempts.maxScore, ...person,
      })
      .from(examAttempts)
      .innerJoin(exams, and(eq(exams.id, examAttempts.examId), eq(exams.tenantId, tenantId)))
      .innerJoin(users, and(eq(users.id, examAttempts.userId), student))
      .orderBy(asc(examAttempts.id)),
  ]);
  const course = new Map(titles.map((c) => [c.id, c]));
  const plain = (p: { id: number; firstName: string; lastName: string; photo: string | null }) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`.trim(), photo: p.photo });

  return list.map((e) => {
    // Everyone in the course can take it. Someone who took it and left the course since stays in the results.
    const students = new Map<number, Student>();
    for (const p of enrolled) if (p.courseId === e.courseId) students.set(p.id, { ...plain(p), state: "none", score: null, of: null });
    for (const a of attempts) {
      if (a.examId !== e.id) continue;
      const before = students.get(a.id)?.state;
      if (!a.completedAt) {
        if (before === "none") students.set(a.id, { ...plain(a), state: "started", score: null, of: null });
        continue;
      }
      const marked = a.score !== null && !!a.of && (e.examType === "mcq" || !!a.reviewedAt);
      students.set(a.id, { ...plain(a), state: marked ? "marked" : "waiting", score: marked ? a.score : null, of: marked ? a.of : null });
    }
    return { ...e, course: course.get(e.courseId) ?? null, students: Array.from(students.values()) };
  });
}

async function examPapers(tenantId: number) {
  const [papers, asked] = await Promise.all([
    db
      .select({
        id: examAttempts.id, userId: examAttempts.userId, examId: examAttempts.examId, completedAt: examAttempts.completedAt, answers: examAttempts.answers,
        feedback: examAttempts.feedback, reviewedAt: examAttempts.reviewedAt, score: examAttempts.score, maxScore: examAttempts.maxScore,
        user: { firstName: users.firstName, lastName: users.lastName, photo: users.profilePhoto },
        exam: { title: exams.title, examType: exams.examType },
        courseId: exams.courseId, thumbnail: courses.thumbnail,
      })
      .from(examAttempts)
      .innerJoin(users, and(eq(users.id, examAttempts.userId), eq(users.tenantId, tenantId)))
      .innerJoin(exams, and(eq(exams.id, examAttempts.examId), eq(exams.tenantId, tenantId)))
      .leftJoin(courses, eq(courses.id, exams.courseId))
      .orderBy(desc(examAttempts.startedAt)),
    db.select({ question: questions }).from(questions).innerJoin(exams, and(eq(exams.id, questions.examId), eq(exams.tenantId, tenantId))).orderBy(asc(questions.order)),
  ]);
  return papers.map(({ courseId, thumbnail, ...paper }) => {
    const own = asked.flatMap(({ question }) => (question.examId === paper.examId ? question : []));
    const { questionResults } = gradeMcqAnswers(own, paper.answers);
    return {
      ...paper,
      course: { id: courseId, thumbnail },
      questions: own.length,
      /** MCQ only: which answers were right, in the order of the questions. */
      right: paper.exam.examType === "mcq" ? own.map((q) => questionResults[q.id] ?? false) : null,
    };
  });
}

export function registerAdminExamRoutes(app: Express) {
  app.get("/api/admin/exam-attempts", requireAdmin, async (req, res) => {
    try {
      res.json(await examPapers(req.user!.tenantId));
    } catch (error) {
      console.error("[admin-exams]", error);
      res.status(500).json({ message: "The papers did not load. Please try again." });
    }
  });

  app.get("/api/admin/exams", requireAdmin, async (req, res) => {
    try {
      res.json(await adminExams(req.user!.tenantId));
    } catch (error) {
      console.error("[admin-exams]", error);
      res.status(500).json({ message: "The exams did not load. Please try again." });
    }
  });
}
