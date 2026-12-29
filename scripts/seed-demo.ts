/**
 * Fills a local database with invented demo data and prints the logins.
 *
 *   npm run seed              only fills an empty database
 *   npm run seed -- --reset   deletes everything first
 *
 * Every person here is made up. It refuses to run when NODE_ENV is production.
 */
import { copyFileSync, mkdirSync } from "fs";
import { randomBytes } from "crypto";
import { sql } from "drizzle-orm";
import { hashPassword } from "../server/auth";
import { db, pool } from "../server/db";
import { dayKey } from "../shared/study-plan";
import * as t from "../shared/schema";
import { COURSES, type Choice } from "./demo-courses";
import { addDemoMessages } from "./demo-messages";

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number, hours = 0) => new Date(Date.now() - days * DAY - hours * 60 * 60 * 1000);

/** The same "random" numbers every run, so screenshots stay the same. */
let state = 42;
const random = () => {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
};
const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));

const [FS, DA, SD, AI] = [0, 1, 2, 3];
type Study = {
  course: number;
  /** Joined through the course's batch; otherwise the student bought the course. */
  batch?: boolean;
  joined: number;
  /** Percent of the lessons done. */
  done: number;
  /** Study plan (Elite only): finish in this many days, on these weekdays (0 = Sunday). */
  plan?: { inDays: number; days: number[] };
};
type Student = {
  name: string;
  gender: "Male" | "Female";
  age: number;
  birthday: string;
  education: string;
  college: string;
  year: string;
  /** Spark comes free with a course. Flow and Elite are bought: days since payment, 30 days long. */
  tier: "Spark" | "Flow" | "Elite";
  paid?: number;
  pay: "upi" | "card" | "netbanking" | "wallet";
  /** Share of quiz and exam questions they get right. */
  skill: number;
  studies: Study[];
};

const STUDENTS: Student[] = [
  {
    name: "Aditya Jadhav", gender: "Male", age: 21, birthday: "03-14", education: "Graduate", college: "Engineering college, Pune", year: "Final Year",
    tier: "Elite", paid: 12, pay: "upi", skill: 0.8,
    studies: [{ course: FS, batch: true, joined: 48, done: 70, plan: { inDays: 24, days: [1, 2, 3, 4, 5] } }, { course: AI, joined: 12, done: 25, plan: { inDays: 45, days: [0, 6] } }],
  },
  {
    name: "Rutuja Shinde", gender: "Female", age: 23, birthday: "08-02", education: "Graduate", college: "Commerce college, Satara", year: "Completed",
    tier: "Flow", paid: 20, pay: "upi", skill: 0.92,
    studies: [{ course: DA, batch: true, joined: 62, done: 100 }],
  },
  {
    name: "Omkar Gaikwad", gender: "Male", age: 19, birthday: "11-27", education: "12th", college: "Science college, Nashik", year: "2nd Year",
    tier: "Spark", pay: "upi", skill: 0.55,
    studies: [{ course: FS, batch: true, joined: 47, done: 30 }],
  },
  {
    name: "Sayali Kulkarni", gender: "Female", age: 27, birthday: "01-19", education: "Postgraduate", college: "University department, Pune", year: "Completed",
    tier: "Elite", paid: 6, pay: "card", skill: 0.88,
    studies: [{ course: AI, joined: 34, done: 65, plan: { inDays: 18, days: [1, 3, 5, 6] } }, { course: DA, joined: 90, done: 100 }],
  },
  {
    name: "Prathamesh Pawar", gender: "Male", age: 31, birthday: "06-08", education: "Graduate", college: "Engineering college, Kolhapur", year: "Completed",
    tier: "Flow", paid: 15, pay: "netbanking", skill: 0.75,
    studies: [{ course: SD, joined: 30, done: 45 }],
  },
  {
    name: "Vaishnavi Deshmukh", gender: "Female", age: 20, birthday: "09-23", education: "Diploma", college: "Polytechnic, Nagpur", year: "3rd Year",
    tier: "Flow", paid: 9, pay: "upi", skill: 0.7,
    studies: [{ course: FS, batch: true, joined: 47, done: 55 }],
  },
  {
    name: "Sagar Bhosale", gender: "Male", age: 36, birthday: "04-30", education: "Postgraduate", college: "Engineering college, Solapur", year: "Completed",
    tier: "Elite", paid: 18, pay: "card", skill: 0.9,
    studies: [{ course: SD, joined: 55, done: 100 }, { course: AI, joined: 18, done: 45 }],
  },
  {
    name: "Pallavi Kadam", gender: "Female", age: 42, birthday: "12-05", education: "Graduate", college: "Arts college, Thane", year: "Completed",
    tier: "Spark", pay: "wallet", skill: 0.65,
    studies: [{ course: DA, batch: true, joined: 33, done: 40 }],
  },
  {
    // Had Flow, and it has just run out
    name: "Tejas Chavan", gender: "Male", age: 25, birthday: "02-11", education: "Graduate", college: "Science college, Aurangabad", year: "Completed",
    tier: "Flow", paid: 33, pay: "upi", skill: 0.6,
    studies: [{ course: AI, joined: 36, done: 35 }],
  },
  {
    // Joined this week
    name: "Snehal More", gender: "Female", age: 29, birthday: "07-16", education: "Graduate", college: "Commerce college, Sangli", year: "Completed",
    tier: "Spark", pay: "upi", skill: 0.6,
    studies: [{ course: DA, batch: true, joined: 4, done: 8 }],
  },
];

const PLANS = {
  Flow: { price: 499, features: ["exams", "certificate", "practice"] as const },
  Elite: { price: 999, features: null },
};

const WRITTEN = [
  {
    q: "A shop app is slow only during a sale. What would you check first, and why?",
    a: "Requests per second and database time in the busy hour. They show whether the servers are full or one slow query holds everything up.",
  },
  {
    q: "When would you add a cache, and what can go wrong with it?",
    a: "When the same data is read far more often than it changes. The risk is showing an old copy, so set a short expiry or clear it on save.",
  },
  {
    q: "Why should a payment job be safe to run twice?",
    a: "The first reply can get lost, so the sender tries again. Saving the payment id and checking it first stops a second charge.",
  },
];
const JS_EXAM: Choice[] = [
  { q: "What does [1, 2, 3].map(x => x * 2) return?", options: ["6", "[2, 4, 6]", "[1, 2, 3, 2]", "undefined"], correct: 1 },
  { q: "Which value is falsy?", options: ['"0"', "[]", "0", "{}"], correct: 2 },
  { q: "What does JSON.stringify do?", options: ["Turns a value into text", "Reads a file", "Sorts an object", "Sends a request"], correct: 0 },
  { q: "Which one compares value and type?", options: ["=", "==", "=>", "==="], correct: 3 },
  { q: "Where does await work?", options: ["In any function", "Only inside loops", "In async functions and modules", "Only in Node"], correct: 2 },
];
const DATA_EXAM: Choice[] = [
  { q: "Which chart fits monthly sales over two years?", options: ["Line", "Pie", "Scatter", "Single number"], correct: 0 },
  { q: "The median of 2, 3, 4, 5, 100 is", options: ["22.8", "3", "5", "4"], correct: 3 },
  { q: "Which SQL clause removes rows before grouping?", options: ["HAVING", "WHERE", "GROUP BY", "ORDER BY"], correct: 1 },
  { q: "In pandas, which method splits rows into groups?", options: ["split", "divide", "groupby", "partition"], correct: 2 },
  { q: "Two columns rise together. This proves", options: ["One causes the other", "Nothing about the cause", "Both are wrong", "They are equal"], correct: 1 },
];
const AI_EXAM: Choice[] = [
  { q: "A model gives a confident but false answer. This is called", options: ["Overfitting", "Hallucination", "Caching", "Tokenising"], correct: 1 },
  { q: "What limits how much text a model can read at once?", options: ["The context window", "The screen size", "The API key", "The font"], correct: 0 },
  { q: "Where should an API key live?", options: ["In the browser", "In the prompt", "In the page source", "On the server"], correct: 3 },
  { q: "What does an agent have that a plain chat does not?", options: ["A name", "A longer answer", "Tools it can call", "A picture"], correct: 2 },
];

const code8 = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => letters[between(0, letters.length - 1)]).join("");
};

async function seed(password: string) {
  const [tenant] = await db.insert(t.tenants).values({ name: "Astravia", subdomain: "demo" }).returning();
  const tenantId = tenant.id;
  const hash = await hashPassword(password);

  const addUser = async (
    username: string, name: string, role: string, n: number,
    about: { gender: string; age: number; birthday: string; education: string; college: string; year: string },
  ) => {
    const [firstName, lastName] = name.split(" ");
    // The birthday that makes them exactly this old today
    const now = new Date();
    const [month, day] = about.birthday.split("-").map(Number);
    const had = now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= day);
    const [row] = await db
      .insert(t.users)
      .values({
        username, password: hash, firstName, lastName, role, tenantId, gender: about.gender,
        email: `${name.toLowerCase().replace(" ", ".")}@example.test`,
        mobileNumber: `900000${String(n).padStart(4, "0")}`,
        dateOfBirth: `${now.getFullYear() - about.age - (had ? 0 : 1)}-${about.birthday}`,
        educationLevel: about.education, schoolCollege: about.college, yearOfStudy: about.year,
      })
      .returning();
    return row;
  };
  const staff = { education: "Postgraduate", college: "Astravia", year: "Completed" };
  const admin = await addUser("demo_admin", "Manasi Deshpande", "admin", 0, { ...staff, gender: "Female", age: 38, birthday: "10-10" });
  const trainer = await addUser("demo_trainer", "Nilesh Patil", "admin", 1, { ...staff, gender: "Male", age: 41, birthday: "05-21" });
  const trainer2 = await addUser("demo_trainer2", "Ashwini Joshi", "admin", 2, { ...staff, gender: "Female", age: 34, birthday: "02-27" });
  const teacherOf = [trainer, trainer2, trainer, trainer2];
  const students = [];
  for (let i = 0; i < STUDENTS.length; i++) {
    students.push({ ...STUDENTS[i], id: (await addUser(`student${String(i + 1).padStart(2, "0")}`, STUDENTS[i].name, "student", i + 10, STUDENTS[i])).id });
  }

  // ---------- Courses, with what they cost ----------
  mkdirSync("uploads/courses", { recursive: true });
  const courses = [];
  for (let c = 0; c < COURSES.length; c++) {
    const seedOf = COURSES[c];
    const all = seedOf.modules.flatMap((m) => m.lessons);
    copyFileSync(`sample-data/covers/${seedOf.cover}`, `uploads/courses/${seedOf.cover}`);
    const [course] = await db
      .insert(t.courses)
      .values({
        title: seedOf.title, description: seedOf.about, category: seedOf.category, difficulty: seedOf.difficulty, duration: seedOf.weeks,
        moduleCount: seedOf.modules.length, lessonCount: all.length, thumbnail: `courses/${seedOf.cover}`,
        instructorId: teacherOf[c].id, tenantId, createdBy: admin.id,
      })
      .returning();
    const lessons: { id: number; moduleId: number }[] = [];
    // `after`: how many lessons come before the quiz, so only students who got that far have tried it
    const quizzes: { id: number; after: number; list: Choice[] }[] = [];
    for (let m = 0; m < seedOf.modules.length; m++) {
      const mod = seedOf.modules[m];
      const [module] = await db.insert(t.modules).values({ title: mod.title, description: mod.about, courseId: course.id, order: m + 1 }).returning();
      for (let l = 0; l < mod.lessons.length; l++) {
        const x = mod.lessons[l];
        const [lesson] = await db
          .insert(t.lessons)
          .values({
            title: x.title, moduleId: module.id, order: l + 1, duration: x.minutes,
            contentType: "video" in x ? "video" : "quiz" in x ? "quiz" : "text",
            content: "video" in x ? `https://www.youtube.com/watch?v=${x.video}` : "body" in x ? x.body : "",
            isRequired: !("quiz" in x),
            quizData: "quiz" in x
              ? { questions: x.quiz.map((q, i) => ({ id: i + 1, text: q.q, options: q.options.map((text, n) => ({ id: n + 1, text, isCorrect: n === q.correct })) })) }
              : null,
          })
          .returning();
        if ("quiz" in x) quizzes.push({ id: lesson.id, after: lessons.length, list: x.quiz });
        else lessons.push({ id: lesson.id, moduleId: module.id });
      }
    }
    const minutes = all.reduce((n, x) => n + ("video" in x ? x.minutes : 0), 0);
    const [pack] = await db
      .insert(t.packages)
      .values({
        tenantId, name: seedOf.title, slug: seedOf.slug, kind: "course", pricePaise: seedOf.price[0] * 100, originalPricePaise: seedOf.price[1] * 100,
        accessDays: 180, videoHours: Math.round(minutes / 6) / 10, courseDurationDays: seedOf.weeks * 7, accessFeatures: [], sortOrder: c + 1,
      })
      .returning();
    await db.insert(t.packageCourses).values({ packageId: pack.id, courseId: course.id });
    courses.push({ id: course.id, title: course.title, lessons, quizzes, pack });
  }
  const planPacks = {} as Record<"Flow" | "Elite", t.Package>;
  for (const name of ["Flow", "Elite"] as const) {
    [planPacks[name]] = await db
      .insert(t.packages)
      .values({
        tenantId, name, slug: name.toLowerCase(), kind: "plan", pricePaise: PLANS[name].price * 100, accessDays: 30,
        accessFeatures: PLANS[name].features && [...PLANS[name].features], sortOrder: name === "Flow" ? 5 : 6,
      })
      .returning();
  }

  // ---------- Batches: Spark only, so each student's own plan decides the rest ----------
  const addBatch = async (name: string, batchCode: string, course: number, started: number, batchTime: string) => {
    const [batch] = await db
      .insert(t.batches)
      .values({
        name, batchCode, courseId: courses[course].id, trainerId: teacherOf[course].id, batchTime, tenantId, createdBy: admin.id,
        startDate: ago(started).toISOString().slice(0, 10), maxStudents: 20, features: [],
      })
      .returning();
    await db.insert(t.batchCourses).values({ batchId: batch.id, courseId: courses[course].id });
    return batch;
  };
  const batches = new Map([
    [FS, await addBatch("Full Stack, morning", "FS-M-01", FS, 48, "09:00 AM")],
    [DA, await addBatch("Data Analyst, evening", "DA-E-01", DA, 62, "06:30 PM")],
  ]);

  // ---------- Payments, access and progress ----------
  const buy = async (userId: number, pack: t.Package, days: number, method: string, status: "paid" | "failed" = "paid") => {
    const at = ago(days, between(1, 8));
    const until = new Date(+at + pack.accessDays! * DAY);
    const id = randomBytes(8).toString("hex");
    const [order] = await db
      .insert(t.orders)
      .values({
        tenantId, userId, packageId: pack.id, packageName: pack.name, kind: pack.kind, amountPaise: pack.pricePaise, status,
        razorpayOrderId: `demo_order_${id}`, razorpayPaymentId: `demo_pay_${id}`, paymentMethod: method, accessFeatures: pack.accessFeatures,
        failureReason: status === "failed" ? "Payment was not completed in the UPI app." : null,
        accessExpiresAt: status === "paid" ? until : null, paidAt: status === "paid" ? at : null, createdAt: at, updatedAt: at,
      })
      .returning();
    return { id: order.id, until };
  };

  for (const s of students) {
    for (const study of s.studies) {
      const { id: courseId, lessons, quizzes, pack } = courses[study.course];
      const batch = study.batch ? batches.get(study.course)! : null;
      const order = batch ? null : await buy(s.id, pack, study.joined, s.pay);
      if (batch) await db.insert(t.batchEnrollments).values({ batchId: batch.id, userId: s.id, enrolledBy: admin.id, enrolledAt: ago(study.joined) });
      await db.insert(t.accessGrants).values({
        userId: s.id, courseId, source: batch ? "batch" : "package", sourceId: batch?.id ?? order!.id, expiresAt: order?.until ?? null,
        grantedBy: batch ? admin.id : null, createdAt: ago(study.joined),
      });

      const count = Math.round((lessons.length * study.done) / 100);
      const last = study.done === 100 ? between(6, 10) : between(1, 2);
      const whenDone = (i: number) => ago(study.joined - ((study.joined - last) * (i + 1)) / count, between(0, 5));
      const finishedAt = study.done === 100 ? whenDone(count - 1) : null;
      await db.insert(t.enrollments).values({
        userId: s.id, courseId, enrolledAt: ago(study.joined), progress: Math.round((count / lessons.length) * 100),
        completedAt: finishedAt, accessExpiresAt: order?.until ?? null,
      });
      for (let i = 0; i < count; i++) {
        const completedAt = i === count - 1 && finishedAt ? finishedAt : whenDone(i);
        await db.insert(t.lessonProgress).values({ userId: s.id, courseId, lessonId: lessons[i].id, moduleId: lessons[i].moduleId, completedAt });
        await db.insert(t.activityLogs).values({ userId: s.id, tenantId, activityType: "lesson_complete", resourceId: lessons[i].id, resourceType: "lesson", timestamp: completedAt });
      }
      await db.insert(t.activityLogs).values({ userId: s.id, tenantId, activityType: "course_view", resourceId: courseId, resourceType: "course", timestamp: ago(0, between(1, 40)) });

      for (const quiz of quizzes.filter((q) => q.after <= count)) {
        const tries = random() < 0.4 ? 2 : 1;
        for (let n = 0; n < tries; n++) {
          const picked = quiz.list.map((q) => (random() < s.skill + n * 0.2 ? q.correct : (q.correct + between(1, 3)) % 4));
          await db.insert(t.quizAttempts).values({
            userId: s.id, lessonId: quiz.id, answers: picked.map((p) => p + 1), total: quiz.list.length,
            score: quiz.list.filter((q, k) => q.correct === picked[k]).length, submitKey: `demo-${quiz.id}-${n}`,
            completedAt: new Date(+whenDone(Math.max(0, quiz.after - 1)) + (n + 1) * 40 * 60_000),
          });
        }
      }
      if (study.plan) {
        await db.insert(t.studyPlans).values({ userId: s.id, courseId, targetDate: dayKey(new Date(Date.now() + study.plan.inDays * DAY)), days: study.plan.days });
      }
      if (finishedAt && s.tier !== "Spark") {
        const c = code8();
        await db.insert(t.certificates).values({
          code: `AS-${c.slice(0, 4)}-${c.slice(4)}`, userId: s.id, courseId, tenantId, studentName: s.name, courseTitle: courses[study.course].title,
          issuedAt: new Date(+finishedAt + 60 * 60_000),
        });
      }
    }
    if (s.tier !== "Spark") await buy(s.id, planPacks[s.tier], s.paid!, s.pay);
  }
  // Omkar tried to buy Flow and the payment did not go through
  await buy(students[2].id, planPacks.Flow, 3, "upi", "failed");

  // ---------- Exams: only Flow and Elite students have taken them ----------
  const addExam = async (values: Pick<t.Exam, "title" | "description" | "duration" | "examType"> & Partial<t.Exam>, course: number) => {
    const [exam] = await db.insert(t.exams).values({ ...values, courseId: courses[course].id, tenantId, createdBy: teacherOf[course].id }).returning();
    return exam;
  };
  const takers = (course: number, least: number) => students.filter((s) => s.tier !== "Spark" && s.studies.some((x) => x.course === course && x.done >= least));

  const choiceExams: [string, string, number, number, Choice[]][] = [
    ["JavaScript basics test", "Values, arrays and waiting.", 15, FS, JS_EXAM],
    ["Data analyst mid-term", "SQL, statistics and charts.", 20, DA, DATA_EXAM],
    ["Generative AI basics", "Models, prompts and keys.", 15, AI, AI_EXAM],
  ];
  for (const [title, description, duration, course, list] of choiceExams) {
    const exam = await addExam({ title, description, duration, examType: "mcq" }, course);
    const rows = await db.insert(t.questions).values(list.map((x, i) => ({ examId: exam.id, text: x.q, options: x.options, correctOption: x.correct, order: i + 1 }))).returning();
    // Students who are not that far yet still have the exam to take
    for (const s of takers(course, 60)) {
      const startedAt = ago(between(4, 9), between(0, 6));
      const picked = list.map((q) => (random() < s.skill ? q.correct : (q.correct + between(1, 3)) % 4));
      const score = list.filter((q, n) => q.correct === picked[n]).length;
      const completedAt = new Date(+startedAt + between(7, 13) * 60_000);
      await db.insert(t.examAttempts).values({
        userId: s.id, examId: exam.id, startedAt, completedAt, reviewedAt: completedAt, score, maxScore: list.length,
        // the app stores the text of the chosen option, not its number
        answers: Object.fromEntries(rows.map((q, n) => [q.id, (q.options as string[])[picked[n]]])),
        feedback: `Auto-graded MCQ: ${score} / ${list.length} correct (${Math.round((score / list.length) * 100)}%).`,
      });
    }
  }
  const design = await addExam({ title: "Design a system that lasts", description: "Three short written answers.", duration: 45, examType: "theory" }, SD);
  const written = await db.insert(t.questions).values(WRITTEN.map((x, i) => ({ examId: design.id, text: x.q, modelAnswer: x.a, order: i + 1 }))).returning();
  const answers = [
    ["I would look at the busy hour first: requests per second, then the slowest query. If CPU is low, the database is the likely cause.", "For pages that many people read. The copy can get old, so I would clear it when the page is saved.", "Because messages can come twice. Check the payment id before charging."],
    ["Check the servers and add more of them.", "When the site is slow. The data can be old.", "So the customer is not charged two times."],
  ];
  // Sagar's paper is marked; Prathamesh's is waiting for the teacher
  for (const [n, s] of [students[6], students[4]].entries()) {
    const startedAt = ago(n === 0 ? 7 : 1, 3);
    await db.insert(t.examAttempts).values({
      userId: s.id, examId: design.id, startedAt, completedAt: new Date(+startedAt + 38 * 60_000), maxScore: 30,
      answers: Object.fromEntries(written.map((q, k) => [q.id, answers[n][k]])),
      ...(n === 0 ? { score: 26, reviewedAt: ago(5), feedback: "Clear reasoning. In the second answer, also say how long the copy may stay." } : {}),
    });
  }
  const upcoming = await addExam({ title: "React and API test", description: "State, routes and status codes.", duration: 40, examType: "theory", batchId: batches.get(FS)!.id, opensAt: ago(-4), closesAt: ago(-6) }, FS);
  await db.insert(t.questions).values([
    { examId: upcoming.id, text: "Where should state live when two components need it?", order: 1 },
    { examId: upcoming.id, text: "A route gets an empty title. What should it send back?", order: 2 },
  ]);

  await addDemoMessages({
    tenantId, admin: admin.id, trainer: trainer.id, trainer2: trainer2.id, courses: courses.map((c) => c.id),
    batches: { fullStack: batches.get(FS)!.id, data: batches.get(DA)!.id },
    students: students.map((s) => ({ id: s.id, courses: s.studies.map((x) => x.course), batch: s.studies.find((x) => x.batch)?.course })),
  });
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refused: NODE_ENV is production.");
  const { rows } = await db.execute(sql`select count(*)::int as n from users`);
  if (process.argv.includes("--reset")) {
    await db.execute(sql`
      truncate tenants, users, password_reset_tokens, courses, modules, lessons, enrollments, access_grants, module_overrides,
        exams, questions, exam_attempts, activity_logs, lesson_progress, quiz_attempts, announcements, notifications, study_plans, forum_threads, forum_replies, certificates, batches, batch_courses,
        batch_enrollments, theme_templates, packages, package_courses, orders, assistant_usage, session restart identity`);
  } else if (Number(rows[0].n) > 0) {
    throw new Error("Refused: this database already has users. Add --reset to delete everything first.");
  }
  const password = process.env.DEMO_PASSWORD || `Demo-${randomBytes(9).toString("base64url")}`;
  await seed(password);
  console.log(`Demo data is ready. Password for every login: ${password}\n`);
  console.log("demo_admin      Manasi Deshpande, admin\ndemo_trainer    Nilesh Patil, teacher\ndemo_trainer2   Ashwini Joshi, teacher\n");
  STUDENTS.forEach((s, i) => {
    const plan = s.tier !== "Spark" && s.paid! > 30 ? `Spark (${s.tier} ended)` : s.tier;
    console.log(`student${String(i + 1).padStart(2, "0")}       ${s.name}, ${s.age}, ${plan}: ${s.studies.map((x) => `${COURSES[x.course].title} ${x.done}%`).join(", ")}`);
  });
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
