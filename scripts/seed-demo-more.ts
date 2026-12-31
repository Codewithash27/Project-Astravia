/**
 * Adds a second group to the demo data, so the lists look used: eight students, four batches, three exams, and what they paid and did.
 *
 *   npx tsx scripts/seed-demo-more.ts      after `npm run seed`; it only adds, and refuses to run twice
 *
 * Every person here is made up. Nothing is picked at random: names, answers and days are written down below.
 */
import { createHash } from "crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, pool } from "../server/db";
import { dayKey } from "../shared/study-plan";
import * as t from "../shared/schema";
import type { Choice } from "./demo-courses";

const DAY = 86_400_000;
/** That many days ago, at this time of the day. */
const at = (daysAgo: number, hour: number, minute = 0) => {
  const d = new Date(Date.now() - daysAgo * DAY);
  d.setHours(hour, minute, 0, 0);
  return d;
};
const plus = (d: Date, minutes: number) => new Date(+d + minutes * 60_000);

type Slug = "full-stack-web-development" | "data-analyst" | "system-design" | "generative-ai";
type Study = { course: Slug; batch?: string; joined: number; done: number; plan?: { inDays: number; days: number[] } };
type Student = {
  username: string; name: string; gender: "Male" | "Female"; born: string; education: string; college: string; year: string; mobile: string;
  pay: "upi" | "card" | "netbanking"; plan?: { slug: "flow" | "elite"; daysAgo: number; refunded?: boolean }; hour: number; studies: Study[];
};

const BATCHES: { code: string; name: string; course: Slug; trainer: string; time: string; started: number }[] = [
  { code: "FS-E-01", name: "Full Stack, evening", course: "full-stack-web-development", trainer: "demo_trainer", time: "07:30 PM", started: 34 },
  { code: "DA-M-01", name: "Data Analyst, morning", course: "data-analyst", trainer: "demo_trainer2", time: "08:00 AM", started: 31 },
  { code: "SD-W-01", name: "System Design, weekend", course: "system-design", trainer: "demo_trainer", time: "11:00 AM", started: 33 },
  { code: "AI-E-01", name: "Generative AI, evening", course: "generative-ai", trainer: "demo_trainer2", time: "08:30 PM", started: 29 },
];

const STUDENTS: Student[] = [
  {
    username: "student11", name: "Shruti Kale", gender: "Female", born: "2004-05-17", education: "Graduate", college: "Engineering college, Amravati", year: "Final Year", mobile: "9000000020",
    pay: "upi", plan: { slug: "elite", daysAgo: 10 }, hour: 21, studies: [{ course: "full-stack-web-development", batch: "FS-E-01", joined: 33, done: 62, plan: { inDays: 21, days: [1, 2, 4, 6] } }],
  },
  {
    username: "student12", name: "Rohan Sawant", gender: "Male", born: "1998-02-09", education: "Graduate", college: "Science college, Ratnagiri", year: "Completed", mobile: "9000000021",
    pay: "card", plan: { slug: "elite", daysAgo: 7 }, hour: 20,
    studies: [{ course: "system-design", batch: "SD-W-01", joined: 32, done: 77, plan: { inDays: 14, days: [0, 6] } }, { course: "generative-ai", joined: 19, done: 33 }],
  },
  {
    username: "student13", name: "Mrunal Thakare", gender: "Female", born: "2000-10-30", education: "Postgraduate", college: "University department, Nagpur", year: "Completed", mobile: "9000000022",
    pay: "netbanking", plan: { slug: "flow", daysAgo: 13 }, hour: 7, studies: [{ course: "data-analyst", batch: "DA-M-01", joined: 30, done: 73 }],
  },
  {
    username: "student14", name: "Kunal Mane", gender: "Male", born: "1993-07-04", education: "Graduate", college: "Engineering college, Satara", year: "Completed", mobile: "9000000023",
    pay: "card", plan: { slug: "flow", daysAgo: 9 }, hour: 22, studies: [{ course: "system-design", batch: "SD-W-01", joined: 32, done: 62 }],
  },
  {
    username: "student15", name: "Gauri Wagh", gender: "Female", born: "1991-03-22", education: "Postgraduate", college: "Commerce college, Nashik", year: "Completed", mobile: "9000000024",
    pay: "upi", plan: { slug: "flow", daysAgo: 11 }, hour: 21, studies: [{ course: "generative-ai", batch: "AI-E-01", joined: 28, done: 58 }, { course: "data-analyst", joined: 20, done: 27 }],
  },
  {
    username: "student16", name: "Aniket Shelar", gender: "Male", born: "2002-08-11", education: "Graduate", college: "Engineering college, Nanded", year: "Completed", mobile: "9000000025",
    pay: "upi", plan: { slug: "flow", daysAgo: 8 }, hour: 19, studies: [{ course: "generative-ai", batch: "AI-E-01", joined: 28, done: 50 }],
  },
  {
    username: "student17", name: "Vedant Phadke", gender: "Male", born: "2003-12-01", education: "Graduate", college: "Science college, Pune", year: "Completed", mobile: "9000000026",
    pay: "upi", plan: { slug: "flow", daysAgo: 12 }, hour: 18, studies: [{ course: "data-analyst", batch: "DA-M-01", joined: 29, done: 55 }, { course: "full-stack-web-development", joined: 6, done: 15 }],
  },
  {
    // Took Flow, changed her mind the next day and got the money back
    username: "student18", name: "Prajakta Nikam", gender: "Female", born: "2006-01-25", education: "12th", college: "Commerce college, Dhule", year: "2nd Year", mobile: "9000000027",
    pay: "upi", plan: { slug: "flow", daysAgo: 6, refunded: true }, hour: 17, studies: [{ course: "full-stack-web-development", batch: "FS-E-01", joined: 15, done: 23 }],
  },
];

const HTML_EXAM: Choice[] = [
  { q: "Which attribute describes a picture to someone who cannot see it?", options: ["title", "alt", "name", "src"], correct: 1 },
  { q: "A label and its input are joined by", options: ["for and id", "class and name", "href and rel", "type and value"], correct: 0 },
  { q: "Which one makes text grow when the reader picks a larger font?", options: ["px", "cm", "pt", "rem"], correct: 3 },
  { q: "What does @media (max-width: 600px) do?", options: ["Loads a video", "Zooms the page", "Applies rules on narrow screens", "Hides the page on phones"], correct: 2 },
  { q: "Which selector is the strongest?", options: ["p", "#total", ".total", "p.total"], correct: 1 },
];
const SQL_EXAM: Choice[] = [
  { q: "Which query counts the orders of each city?", options: ["SELECT city, COUNT(*) FROM orders GROUP BY city", "SELECT COUNT(city) FROM orders", "SELECT city FROM orders ORDER BY city", "SELECT DISTINCT city FROM orders"], correct: 0 },
  { q: "How do you find rows where phone is empty (NULL)?", options: ["phone = NULL", "phone = ''", "phone IS NULL", "phone LIKE NULL"], correct: 2 },
  { q: "What does DISTINCT do?", options: ["Sorts the rows", "Removes repeated rows from the result", "Deletes duplicates from the table", "Counts the rows"], correct: 1 },
  { q: "Customers without any order are found with", options: ["INNER JOIN", "UNION", "CROSS JOIN", "LEFT JOIN, then WHERE orders.id IS NULL"], correct: 3 },
  { q: "UPDATE without WHERE changes", options: ["Every row", "The first row", "No row", "Only empty rows"], correct: 0 },
];
const PROMPT_EXAM = [
  { q: "Write a prompt that turns a customer's email into three fields: name, order number and problem.", a: "Says the task, shows the email as data, names the three fields and the format (for example JSON), and says what to do when a field is missing." },
  { q: "Your assistant answers from the company's leave policy. How do you stop it from guessing?", a: "Tell it to use only the given text, to quote the line it used, and to say it could not find the answer when the text does not have it." },
];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refused: NODE_ENV is production.");
  if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL!).hostname)) throw new Error("Refused: this is not a local database.");
  await db.transaction(async (tx) => {
    const staff = await tx.select().from(t.users).where(inArray(t.users.username, ["demo_admin", "demo_trainer", "demo_trainer2"]));
    const userOf = (name: string) => staff.find((u) => u.username === name)!;
    const admin = userOf("demo_admin");
    if (!admin) throw new Error("Run `npm run seed` first.");
    const { tenantId } = admin;
    if ((await tx.select().from(t.batches).where(inArray(t.batches.batchCode, BATCHES.map((b) => b.code)))).length) throw new Error("Refused: this data is already there.");
    const old = await tx.select().from(t.users).where(and(eq(t.users.tenantId, tenantId), eq(t.users.role, "student")));
    // The new logins get the password the other demo logins have
    const { password } = old.find((u) => u.username === "student03")!;

    const packs = await tx.select().from(t.packages).where(eq(t.packages.tenantId, tenantId));
    const packOf = (slug: string) => packs.find((p) => p.slug === slug)!;
    const links = await tx.select().from(t.packageCourses).where(inArray(t.packageCourses.packageId, packs.map((p) => p.id)));
    const courseOf = (slug: Slug) => links.find((l) => l.packageId === packOf(slug).id)!.courseId;

    // ---------- Batches ----------
    const batches = new Map<string, t.Batch>();
    for (const b of BATCHES) {
      const courseId = courseOf(b.course);
      const [row] = await tx.insert(t.batches).values({
        name: b.name, batchCode: b.code, courseId, trainerId: userOf(b.trainer).id, batchTime: b.time, tenantId, createdBy: admin.id,
        startDate: dayKey(at(b.started, 12)), maxStudents: 20, features: [], createdAt: at(b.started + 1, 16),
      }).returning();
      await tx.insert(t.batchCourses).values({ batchId: row.id, courseId });
      batches.set(b.code, row);
    }

    // ---------- Students, what they paid and how far they are ----------
    const buy = async (userId: number, key: string, pack: t.Package, paidAt: Date, method: string, refunded = false) => {
      const id = createHash("sha256").update(`${key}/${pack.slug}`).digest("hex").slice(0, 16);
      const until = new Date(+paidAt + pack.accessDays! * DAY);
      const [order] = await tx.insert(t.orders).values({
        tenantId, userId, packageId: pack.id, packageName: pack.name, kind: pack.kind, amountPaise: pack.pricePaise, status: refunded ? "refunded" : "paid",
        razorpayOrderId: `demo_order_${id}`, razorpayPaymentId: `demo_pay_${id}`, paymentMethod: method, accessFeatures: pack.accessFeatures,
        accessExpiresAt: until, paidAt, createdAt: paidAt, updatedAt: refunded ? plus(paidAt, 26 * 60) : paidAt,
      }).returning();
      return { id: order.id, until };
    };
    const ids = new Map(old.map((u) => [u.username, u.id]));
    for (const s of STUDENTS) {
      const [firstName, lastName] = s.name.split(" ");
      const [user] = await tx.insert(t.users).values({
        username: s.username, password, firstName, lastName, role: "student", tenantId, gender: s.gender, email: `${firstName}.${lastName}@example.test`.toLowerCase(),
        mobileNumber: s.mobile, dateOfBirth: s.born, educationLevel: s.education, schoolCollege: s.college, yearOfStudy: s.year,
      }).returning();
      ids.set(s.username, user.id);
      for (const study of s.studies) {
        const courseId = courseOf(study.course);
        const joinedAt = at(study.joined, 11, 20);
        const batch = study.batch ? batches.get(study.batch)! : null;
        const order = batch ? null : await buy(user.id, s.username, packOf(study.course), joinedAt, s.pay);
        if (batch) await tx.insert(t.batchEnrollments).values({ batchId: batch.id, userId: user.id, enrolledBy: admin.id, enrolledAt: joinedAt });
        await tx.insert(t.accessGrants).values({
          userId: user.id, courseId, source: batch ? "batch" : "package", sourceId: batch?.id ?? order!.id, expiresAt: order?.until ?? null, grantedBy: batch ? admin.id : null, createdAt: joinedAt,
        });

        const all = await tx.select({ id: t.lessons.id, moduleId: t.lessons.moduleId, type: t.lessons.contentType, quiz: t.lessons.quizData })
          .from(t.lessons).innerJoin(t.modules, eq(t.modules.id, t.lessons.moduleId)).where(eq(t.modules.courseId, courseId)).orderBy(asc(t.modules.order), asc(t.lessons.order));
        const lessons = all.filter((l) => l.type !== "quiz");
        const count = Math.round((lessons.length * study.done) / 100);
        await tx.insert(t.enrollments).values({ userId: user.id, courseId, enrolledAt: joinedAt, progress: Math.round((count / lessons.length) * 100), accessExpiresAt: order?.until ?? null });
        // Lessons are spread evenly from the first evening to yesterday, at the hour this student studies
        const doneAt = (n: number) => at(Math.max(1, Math.round(study.joined - 1 - ((study.joined - 2) * n) / Math.max(1, count - 1))), s.hour, 5 + ((n * 7) % 45));
        let n = 0;
        for (const lesson of all) {
          if (lesson.type !== "quiz") {
            if (n === count) break;
            const completedAt = doneAt(n++);
            await tx.insert(t.lessonProgress).values({ userId: user.id, courseId, lessonId: lesson.id, moduleId: lesson.moduleId, completedAt });
            await tx.insert(t.activityLogs).values({ userId: user.id, tenantId, activityType: "lesson_complete", resourceId: lesson.id, resourceType: "lesson", timestamp: completedAt });
            continue;
          }
          // One wrong answer in the first quiz of a course, none later
          const { questions } = lesson.quiz as { questions: { options: { id: number; isCorrect: boolean }[] }[] };
          const slip = n <= 5 ? questions.length - 1 : -1;
          const answers = questions.map((q, i) => q.options.find((o) => o.isCorrect !== (i === slip))!.id);
          await tx.insert(t.quizAttempts).values({
            userId: user.id, lessonId: lesson.id, answers, total: questions.length, score: questions.length - (slip < 0 ? 0 : 1), submitKey: `demo-${lesson.id}-0`, completedAt: plus(doneAt(Math.max(0, n - 1)), 12),
          });
        }
        await tx.insert(t.activityLogs).values({ userId: user.id, tenantId, activityType: "course_view", resourceId: courseId, resourceType: "course", timestamp: at(1, s.hour, 2) });
        if (study.plan) await tx.insert(t.studyPlans).values({ userId: user.id, courseId, targetDate: dayKey(new Date(Date.now() + study.plan.inDays * DAY)), days: study.plan.days });
      }
      if (s.plan) await buy(user.id, s.username, packOf(s.plan.slug), at(s.plan.daysAgo, 13, 40), s.pay, s.plan.refunded);
    }

    // ---------- Exams and papers ----------
    const addExam = async (values: Pick<t.Exam, "title" | "description" | "duration" | "examType"> & Partial<t.Exam>, course: Slug, teacher: string) =>
      (await tx.insert(t.exams).values({ ...values, courseId: courseOf(course), tenantId, createdBy: userOf(teacher).id }).returning())[0];
    const html = await addExam({ title: "HTML and CSS check", description: "Labels, units and narrow screens.", duration: 10, examType: "mcq" }, "full-stack-web-development", "demo_trainer");
    await tx.insert(t.questions).values(HTML_EXAM.map((x, i) => ({ examId: html.id, text: x.q, options: x.options, correctOption: x.correct, order: i + 1 })));
    const sqlTest = await addExam({ title: "SQL practice test", description: "Counting, joins and empty values.", duration: 20, examType: "mcq", opensAt: at(12, 9), closesAt: at(5, 21) }, "data-analyst", "demo_trainer2");
    await tx.insert(t.questions).values(SQL_EXAM.map((x, i) => ({ examId: sqlTest.id, text: x.q, options: x.options, correctOption: x.correct, order: i + 1 })));
    const prompt = await addExam({ title: "Prompt writing test", description: "Two prompts for real work.", duration: 30, examType: "theory" }, "generative-ai", "demo_trainer2");
    await tx.insert(t.questions).values(PROMPT_EXAM.map((x, i) => ({ examId: prompt.id, text: x.q, modelAnswer: x.a, order: i + 1 })));

    const exams = await tx.select().from(t.exams).where(eq(t.exams.tenantId, tenantId));
    const questionsOf = (examId: number) => tx.select().from(t.questions).where(eq(t.questions.examId, examId)).orderBy(asc(t.questions.order));
    const examOf = (title: string) => exams.find((e) => e.title === title)!;
    /** `wrong`: which questions were answered with a neighbouring option. */
    const sitChoice = async (title: string, username: string, startedAt: Date, minutes: number, wrong: number[]) => {
      const exam = examOf(title);
      const list = await questionsOf(exam.id);
      const picked = list.map((q, i) => (q.options as string[])[wrong.includes(i + 1) ? (q.correctOption! + 1) % 4 : q.correctOption!]);
      const score = list.length - wrong.length;
      const completedAt = plus(startedAt, minutes);
      await tx.insert(t.examAttempts).values({
        userId: ids.get(username)!, examId: exam.id, startedAt, completedAt, reviewedAt: completedAt, score, maxScore: list.length,
        answers: Object.fromEntries(list.map((q, i) => [q.id, picked[i]])), feedback: `Auto-graded MCQ: ${score} / ${list.length} correct (${Math.round((score / list.length) * 100)}%).`,
      });
    };
    const sitWritten = async (title: string, username: string, startedAt: Date, minutes: number, answers: string[], marks?: { score: number; feedback: string; at: Date }) => {
      const exam = examOf(title);
      const list = await questionsOf(exam.id);
      await tx.insert(t.examAttempts).values({
        userId: ids.get(username)!, examId: exam.id, startedAt, completedAt: plus(startedAt, minutes), maxScore: list.length * 10, answers: Object.fromEntries(list.map((q, i) => [q.id, answers[i]])),
        ...(marks ? { score: marks.score, feedback: marks.feedback, reviewedAt: marks.at } : {}),
      });
    };
    await sitChoice("HTML and CSS check", "student11", at(8, 21, 10), 7, [5]);
    await sitChoice("HTML and CSS check", "student06", at(6, 20, 15), 9, [3, 5]);
    await sitChoice("JavaScript basics test", "student11", at(3, 21, 5), 11, [2]);
    await sitChoice("SQL practice test", "student13", at(10, 7, 10), 14, []);
    await sitChoice("SQL practice test", "student17", at(9, 18, 20), 18, [4, 5]);
    await sitChoice("SQL practice test", "student02", at(8, 19, 0), 12, [4]);
    await sitChoice("Data analyst mid-term", "student13", at(4, 7, 15), 16, [4]);
    await sitChoice("Generative AI basics", "student15", at(7, 21, 0), 10, [2]);
    await sitChoice("Generative AI basics", "student16", at(5, 19, 10), 12, [1, 4]);
    await sitWritten("Design a system that lasts", "student12", at(5, 20, 0), 41, [
      "First I check how many requests come in the sale hour and how long the database takes. If one query is slow, more servers will not help.",
      "For product pages, because thousands read them and the price changes once a day. If the price changes and the cache is not cleared, people see the wrong price.",
      "The network can fail after the money is taken but before we hear back. We save the payment id, so the second try finds it and stops.",
    ], { score: 27, feedback: "Very good, with real examples. Add how you would notice that the cached price is old.", at: at(3, 16, 30) });
    await sitWritten("Design a system that lasts", "student14", at(2, 22, 0), 36, [
      "I would look at CPU and memory of the servers during the sale, then at the slowest database query.",
      "When many people open the same page. The problem is that the saved copy may be older than the real data.",
      "Because the user may press Pay two times. The order number must be checked before charging again.",
    ]);
    await sitWritten("Prompt writing test", "student04", at(4, 20, 0), 24, [
      "Read the email between the lines ---. Return JSON with name, order_number and problem. Problem is one short sentence. If something is not in the email, use null.",
      "I give it the policy text and say: answer only from this text and quote the line. If the text has no answer, say you could not find it and give the HR email.",
    ], { score: 19, feedback: "Clear and ready to use. Good that you said what to do when a field is missing.", at: at(2, 17, 0) });
    await sitWritten("Prompt writing test", "student16", at(3, 19, 30), 27, [
      "Find the name, order number and problem in this email and give them as a list.",
      "I would tell it to answer only from the policy.",
    ], { score: 12, feedback: "The idea is right. Say what to return when the order number is missing, and ask for the line it used.", at: at(2, 17, 20) });
    await sitWritten("Prompt writing test", "student15", at(1, 21, 5), 26, [
      "You sort support emails. Take the email below and return three lines: Name, Order number, Problem. Write 'not given' if one is missing. Do not add anything else.",
      "Use only the policy text I paste. Show the sentence the answer came from. If it is not there, reply that the policy does not say it.",
    ]);

    // ---------- Announcements and questions ----------
    const announce = async (a: { title: string; body: string; audience: "all" | "batch"; targetId: number | null; createdBy: number }, to: string[], when: Date, readers: string[]) => {
      const [row] = await tx.insert(t.announcements).values({ ...a, tenantId, createdAt: when }).returning();
      await tx.insert(t.notifications).values(to.map((u) => ({
        userId: ids.get(u)!, kind: "announcement" as const, title: a.title, body: a.body, announcementId: row.id, createdAt: when, readAt: readers.includes(u) ? plus(when, 50 + 35 * readers.indexOf(u)) : null,
      })));
    };
    await announce({ title: "No live classes on 1 January", body: "All batches are off on New Year's Day. Recorded lessons stay open, and classes start again on 2 January at the usual time.", audience: "all", targetId: null, createdBy: admin.id },
      Array.from(ids.keys()), at(2, 10, 0), ["student02", "student04", "student07", "student11", "student12", "student13", "student15", "student16"]);
    await announce({ title: "Weekend class: bring one app you use daily", body: "On Saturday we draw how it works behind the screen: servers, database and cache. Paper is enough.", audience: "batch", targetId: batches.get("SD-W-01")!.id, createdBy: userOf("demo_trainer").id },
      ["student12", "student14"], at(1, 17, 30), ["student12"]);
    await announce({ title: "Finish the pandas lesson before Saturday", body: "We group the sales sheet by city in class, so please watch the first pandas video once.", audience: "batch", targetId: batches.get("DA-M-01")!.id, createdBy: userOf("demo_trainer2").id },
      ["student13", "student17"], at(1, 18, 30), ["student13", "student17"]);

    const ask = async (course: Slug, username: string, title: string, body: string, when: Date, replies: { by: number; body: string; at: Date; answer?: boolean }[]) => {
      const userId = ids.get(username)!;
      const [thread] = await tx.insert(t.forumThreads).values({ courseId: courseOf(course), userId, title, body, createdAt: when, lastActivityAt: replies[replies.length - 1].at }).returning();
      for (const r of replies) {
        const [row] = await tx.insert(t.forumReplies).values({ threadId: thread.id, userId: r.by, body: r.body, createdAt: r.at }).returning();
        if (r.answer) await tx.update(t.forumThreads).set({ answerId: row.id }).where(eq(t.forumThreads.id, thread.id));
      }
    };
    await ask("full-stack-web-development", "student11", "Why does my useEffect run two times?", "I print a line inside useEffect with an empty list. It shows twice in the console when the page opens.", at(4, 21, 30), [
      { by: userOf("demo_trainer").id, body: "That is React's StrictMode. While you develop, it runs each effect one extra time to show missing clean-up code. In the finished build it runs once.", at: at(3, 10, 10), answer: true },
    ]);
    await ask("system-design", "student12", "Index first or cache first?", "My search page takes three seconds. Should I add Redis, or look at the query?", at(6, 20, 40), [
      { by: ids.get("student07")!, body: "I would look at the query. A cache only hides it until the data changes.", at: at(6, 21, 25) },
      { by: userOf("demo_trainer").id, body: "Agreed. Run EXPLAIN, add the index it is missing, and measure again. Cache only if it is still too slow for many readers.", at: at(5, 11, 0), answer: true },
    ]);
  });
  console.log("Added: 8 students (student11 to student18), 4 batches, 3 exams, with payments, papers and progress.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
