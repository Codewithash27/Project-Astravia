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
import * as t from "../shared/schema";

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number, hours = 0) => new Date(Date.now() - days * DAY - hours * 60 * 60 * 1000);

/** The same "random" numbers every run, so screenshots stay the same. */
let state = 42;
const random = () => {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
};
const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));

type LessonSeed = { title: string; minutes: number; body: string };
type CourseSeed = {
  title: string;
  category: string;
  difficulty: string;
  weeks: number;
  cover: string;
  about: string;
  modules: { title: string; about: string; lessons: LessonSeed[] }[];
};

const code = (text: string) =>
  `<pre><code>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</code></pre>`;

const COURSES: CourseSeed[] = [
  {
    title: "Full Stack Web Development",
    category: "Development",
    difficulty: "Intermediate",
    weeks: 8,
    cover: "full-stack.webp",
    about: "Build a working web app from the first HTML page to a small API with a database behind it.",
    modules: [
      {
        title: "HTML and CSS",
        about: "Structure a page, then lay it out.",
        lessons: [
          {
            title: "A page that makes sense without CSS",
            minutes: 12,
            body: `<h2>Start with meaning</h2><p>Use the element that says what a thing is: <code>nav</code> for the menu, <code>main</code> for the content, <code>button</code> for an action. Screen readers and search engines read the same structure you do.</p>${code('<main>\n  <h1>Courses</h1>\n  <article>\n    <h2>SQL basics</h2>\n    <a href="/sql">Open course</a>\n  </article>\n</main>')}<p><strong>Try it:</strong> turn off the styles in your browser. If the page still reads in the right order, the structure is good.</p>`,
          },
          {
            title: "Layout with Flexbox and Grid",
            minutes: 18,
            body: `<h2>One direction or two?</h2><p>Flexbox lines things up in one direction, such as a toolbar. Grid places them in rows and columns, such as a page of cards.</p>${code(".cards {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));\n  gap: 16px;\n}")}<p>With <code>auto-fill</code> the number of columns follows the width of the screen, so this needs no media query.</p>`,
          },
        ],
      },
      {
        title: "JavaScript that people can read",
        about: "Values, functions and waiting for things.",
        lessons: [
          {
            title: "const, let and small functions",
            minutes: 14,
            body: `<h2>Say what will not change</h2><p>Use <code>const</code> unless the value really is reassigned. A reader then knows which names to watch.</p>${code("const prices = [499, 1299, 899];\nconst total = prices.reduce((sum, price) => sum + price, 0);")}<p>Keep a function to one job and name it after the result: <code>totalPrice</code>, not <code>process</code>.</p>`,
          },
          {
            title: "Promises and async / await",
            minutes: 20,
            body: `<h2>Waiting without freezing</h2><p>A promise is a value that arrives later. <code>await</code> pauses only this function, so the page keeps working.</p>${code('async function loadCourses() {\n  const response = await fetch("/api/courses");\n  if (!response.ok) throw new Error("Could not load courses");\n  return response.json();\n}')}<p><strong>Remember:</strong> <code>fetch</code> does not fail on a 404 or 500. Check <code>response.ok</code> yourself.</p>`,
          },
        ],
      },
      {
        title: "React and a small API",
        about: "Show data, change it, save it.",
        lessons: [
          {
            title: "State, props and one source of truth",
            minutes: 22,
            body: `<h2>Keep each fact in one place</h2><p>State lives in the closest component that everyone using it shares. Anything you can work out from state should not be stored again.</p>${code("const [items, setItems] = useState([]);\nconst total = items.reduce((sum, item) => sum + item.price, 0);")}<p>Here <code>total</code> can never disagree with <code>items</code>.</p>`,
          },
          {
            title: "An Express route with checks",
            minutes: 24,
            body: `<h2>Never trust the request</h2><p>Check the input first, then do the work, then answer with the right status code.</p>${code('app.post("/api/courses", (req, res) => {\n  const title = String(req.body.title ?? "").trim();\n  if (!title) return res.status(400).json({ message: "A title is required" });\n  res.status(201).json(createCourse(title));\n});')}`,
          },
        ],
      },
    ],
  },
  {
    title: "Python for Data Analysis",
    category: "Data Science",
    difficulty: "Beginner",
    weeks: 6,
    cover: "python.webp",
    about: "Go from a messy spreadsheet to a clear answer and a chart that shows it.",
    modules: [
      {
        title: "Python basics",
        about: "Lists, dictionaries and loops.",
        lessons: [
          {
            title: "Lists and dictionaries",
            minutes: 15,
            body: `<h2>Two ways to keep things together</h2><p>A list keeps an order. A dictionary finds a value by its name.</p>${code('marks = [72, 88, 65]\nstudent = {"name": "Diya", "marks": marks}\nprint(student["name"], max(student["marks"]))')}`,
          },
          {
            title: "Functions that return an answer",
            minutes: 14,
            body: `<h2>Return, do not print</h2><p>A function that returns its result can be tested and used again. One that prints can only be looked at.</p>${code("def average(values):\n    return sum(values) / len(values) if values else 0")}`,
          },
        ],
      },
      {
        title: "Tables with pandas",
        about: "Load, clean and group.",
        lessons: [
          {
            title: "Load a file and look at it first",
            minutes: 18,
            body: `<h2>Five rows and the types</h2><p>Before any analysis, look at the data. Wrong types are the most common cause of a wrong answer.</p>${code('import pandas as pd\n\nsales = pd.read_csv("sales.csv", parse_dates=["date"])\nprint(sales.head())\nprint(sales.dtypes)')}`,
          },
          {
            title: "Group and compare",
            minutes: 21,
            body: `<h2>One row for each group</h2><p><code>groupby</code> splits the table, works out a number for each part and puts them back together.</p>${code('by_city = sales.groupby("city")["amount"].agg(["count", "sum", "mean"])\nprint(by_city.sort_values("sum", ascending=False))')}`,
          },
        ],
      },
      {
        title: "Charts people understand",
        about: "Pick the chart from the question.",
        lessons: [
          {
            title: "Bars to compare, lines for time",
            minutes: 16,
            body: `<h2>Start from the question</h2><p>"Which city sold most?" is a comparison, so use bars and sort them. "Are sales growing?" is about time, so use a line.</p>${code('monthly = sales.resample("MS", on="date")["amount"].sum()\nmonthly.plot(title="Sales by month")')}`,
          },
        ],
      },
    ],
  },
  {
    title: "UI/UX Design Foundations",
    category: "Design",
    difficulty: "Beginner",
    weeks: 4,
    cover: "design.webp",
    about: "Understand what people need, sketch it quickly and test it before anyone writes code.",
    modules: [
      {
        title: "Understand the person",
        about: "Talk before you draw.",
        lessons: [
          {
            title: "Five interviews are a good start",
            minutes: 13,
            body: "<h2>Ask about the last time</h2><p>\"Tell me about the last time you booked a class\" gives you facts. \"Would you use an app for this?\" gives you politeness.</p><p>Write down what people did and the exact words they used. Those words often become the labels in your design.</p>",
          },
          {
            title: "Turn notes into one clear problem",
            minutes: 15,
            body: "<h2>Who, what, why</h2><p>Write it as one sentence: <em>A working parent needs to see this week's fees before Friday, because the late charge starts on Saturday.</em></p><p>If a design idea does not help with that sentence, it can wait.</p>",
          },
        ],
      },
      {
        title: "Wireframes and prototypes",
        about: "Cheap drawings first.",
        lessons: [
          {
            title: "Draw three versions, not one",
            minutes: 17,
            body: "<h2>Grey boxes only</h2><p>Leave out colour and pictures, so that people talk about the order and the words. Three quick versions make it easier to give honest feedback than one polished screen.</p>",
          },
          {
            title: "Test with a task",
            minutes: 19,
            body: "<h2>Stay quiet and watch</h2><p>Give the person a task, such as \"Find your result for the last exam\", and do not help. Note where they stop, go back or ask.</p><p>Fix the place where most people stopped, then test again.</p>",
          },
        ],
      },
    ],
  },
  {
    title: "Cloud and DevOps Basics",
    category: "Cloud",
    difficulty: "Advanced",
    weeks: 6,
    cover: "cloud.webp",
    about: "Package an app, test it on every change and run it on a server you can trust.",
    modules: [
      {
        title: "Containers with Docker",
        about: "The same app on every machine.",
        lessons: [
          {
            title: "Images and containers",
            minutes: 16,
            body: `<h2>A recipe and a meal</h2><p>An image is the recipe: files and settings that do not change. A container is one running copy of it. You can start ten containers from one image.</p>${code("docker build -t my-app .\ndocker run -p 8080:8080 my-app")}`,
          },
          {
            title: "A small and safe Dockerfile",
            minutes: 20,
            body: `<h2>Copy the package list first</h2><p>Docker keeps each step. When only your code changes, the slow install step is reused.</p>${code('FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nUSER node\nCMD ["node", "server.js"]')}<p><code>USER node</code> means the app does not run as root.</p>`,
          },
        ],
      },
      {
        title: "Checks on every change",
        about: "Let a machine do the boring part.",
        lessons: [
          {
            title: "What a pipeline should do",
            minutes: 18,
            body: "<h2>Fast checks first</h2><p>Run the type check and the unit tests first, because they fail in seconds. Build the image only when they pass, and release only what was tested.</p>",
          },
          {
            title: "Keep secrets out of the code",
            minutes: 14,
            body: "<h2>A deleted key is still public</h2><p>Git keeps every old version, so removing a key in a new commit does not hide it. Put keys in environment variables. If one was ever pushed, replace it with a new one.</p>",
          },
        ],
      },
    ],
  },
];

const STUDENTS = [
  "Aarav Mehta", "Diya Kulkarni", "Kabir Rao", "Meera Joshi", "Rohan Patil", "Isha Desai",
  "Vivaan Shetty", "Anaya Iyer", "Arjun Gokhale", "Sara Bhat", "Neel Nair", "Tara Pawar",
];

const WRITTEN = [
  {
    q: "What is the difference between let and const?",
    a: "A const name cannot be reassigned after it is set, a let name can. An object in a const can still have its fields changed.",
  },
  {
    q: "Explain what a Promise is, with one example.",
    a: "It is a value that will be ready later. fetch returns a promise, so we wait for it with await before we read the data.",
  },
  {
    q: "Why should you check response.ok after a fetch?",
    a: "Because fetch only fails when there is no connection. A 404 or 500 still counts as an answer, so we have to check it.",
  },
];

const PYTHON_QUIZ = [
  { q: "Which keyword defines a function?", options: ["func", "def", "function", "lambda"], correct: 1 },
  { q: "What does len([1, 2, 3]) return?", options: ["2", "3", "4", "An error"], correct: 1 },
  { q: "Which library gives you DataFrames?", options: ["NumPy", "Flask", "pandas", "Requests"], correct: 2 },
  { q: "Which method splits a table into groups?", options: ["groupby", "split", "divide", "partition"], correct: 0 },
];

const DOCKER_QUIZ = [
  { q: "What does a Dockerfile describe?", options: ["How to build an image", "A running container", "A network", "A user"], correct: 0 },
  { q: "What is a container?", options: ["A virtual machine", "A running copy of an image", "A Git branch", "A log file"], correct: 1 },
  { q: "Which command lists running containers?", options: ["docker ls", "docker ps", "docker show", "docker top"], correct: 1 },
];

const FLEXBOX_QUIZ = [
  { q: "Which property lines items up along the main axis?", options: ["align-items", "justify-content", "flex-wrap", "order"], correct: 1 },
  { q: "Which layout is made for rows and columns together?", options: ["Grid", "Float", "Inline", "Flexbox"], correct: 0 },
  { q: "Which element holds the main content of a page?", options: ["section", "div", "main", "body"], correct: 2 },
  { q: "What adds space between flex items?", options: ["margin-auto", "spacing", "gutter", "gap"], correct: 3 },
  { q: "Which tag labels a form field?", options: ["label", "title", "legend", "span"], correct: 0 },
];

async function seed(password: string) {
  const [tenant] = await db.insert(t.tenants).values({ name: "Astralis", subdomain: "demo" }).returning();
  const tenantId = tenant.id;
  const hash = await hashPassword(password);

  const addUser = async (username: string, name: string, role: string, n: number) => {
    const [firstName, lastName] = name.split(" ");
    const [row] = await db
      .insert(t.users)
      .values({
        username, password: hash, firstName, lastName, role, tenantId,
        email: `${username}@example.test`,
        mobileNumber: `900000${String(n).padStart(4, "0")}`,
        dateOfBirth: "2003-05-14",
        educationLevel: "Undergraduate",
        schoolCollege: "Demo College of Engineering",
        yearOfStudy: String((n % 3) + 1),
      })
      .returning();
    return row;
  };
  const admin = await addUser("demo_admin", "Neha Sharma", "admin", 0);
  const trainer = await addUser("demo_trainer", "Vikram Sethi", "admin", 1);
  const students = [];
  for (let i = 0; i < STUDENTS.length; i++) {
    students.push(await addUser(`student${String(i + 1).padStart(2, "0")}`, STUDENTS[i], "student", i + 10));
  }

  mkdirSync("uploads/courses", { recursive: true });
  const courses: { id: number; title: string; lessons: { id: number; moduleId: number }[] }[] = [];
  for (const c of COURSES) {
    copyFileSync(`sample-data/covers/${c.cover}`, `uploads/courses/${c.cover}`);
    const [course] = await db
      .insert(t.courses)
      .values({
        title: c.title, description: c.about, category: c.category, difficulty: c.difficulty,
        duration: c.weeks, moduleCount: c.modules.length, lessonCount: c.modules.reduce((n, m) => n + m.lessons.length, 0),
        thumbnail: `courses/${c.cover}`, instructorId: trainer.id, tenantId, createdBy: admin.id,
      })
      .returning();
    const lessons = [];
    for (let m = 0; m < c.modules.length; m++) {
      const mod = c.modules[m];
      const [module] = await db
        .insert(t.modules)
        .values({ title: mod.title, description: mod.about, courseId: course.id, order: m + 1 })
        .returning();
      for (let l = 0; l < mod.lessons.length; l++) {
        const { title, minutes, body } = mod.lessons[l];
        const [lesson] = await db
          .insert(t.lessons)
          .values({ title, content: body, contentType: "text", moduleId: module.id, order: l + 1, duration: minutes })
          .returning();
        lessons.push({ id: lesson.id, moduleId: module.id });
      }
    }
    courses.push({ id: course.id, title: course.title, lessons });
  }

  const addBatch = async (name: string, batchCode: string, course: number, started: number, batchTime: string) => {
    const [batch] = await db
      .insert(t.batches)
      .values({
        name, batchCode, courseId: courses[course].id, trainerId: trainer.id, batchTime, tenantId, createdBy: admin.id,
        startDate: ago(started).toISOString().slice(0, 10), maxStudents: 20,
      })
      .returning();
    await db.insert(t.batchCourses).values({ batchId: batch.id, courseId: courses[course].id });
    return batch;
  };
  const batches = [
    await addBatch("Full Stack, morning", "FS-M-01", 0, 45, "09:00 AM"),
    await addBatch("Data Analysis, evening", "DA-E-01", 1, 35, "06:00 PM"),
  ];

  const enrol = async (userId: number, course: number, source: "batch" | "manual", sourceId: number, done: number) => {
    const { id: courseId, lessons } = courses[course];
    const count = Math.round((lessons.length * done) / 100);
    const finished = count === lessons.length;
    await db.insert(t.enrollments).values({
      userId, courseId, enrolledAt: ago(between(25, 40)),
      progress: Math.round((count / lessons.length) * 100), completedAt: finished ? ago(2) : null,
    });
    await db.insert(t.accessGrants).values({ userId, courseId, source, sourceId, grantedBy: admin.id });
    for (let i = 0; i < count; i++) {
      const when = ago(Math.max(1, 22 - i * 3), between(0, 9));
      await db.insert(t.lessonProgress).values({
        userId, courseId, lessonId: lessons[i].id, moduleId: lessons[i].moduleId, completedAt: when,
      });
      await db.insert(t.activityLogs).values({
        userId, tenantId, activityType: "lesson_complete", resourceId: lessons[i].id, resourceType: "lesson", timestamp: when,
      });
    }
    await db.insert(t.activityLogs).values({
      userId, tenantId, activityType: "course_view", resourceId: courseId, resourceType: "course", timestamp: ago(0, between(1, 60)),
    });
  };
  for (let i = 0; i < students.length; i++) {
    const batch = i % 2;
    await db.insert(t.batchEnrollments).values({ batchId: batches[batch].id, userId: students[i].id, enrolledBy: admin.id });
    await enrol(students[i].id, batch, "batch", batches[batch].id, i === 0 ? 67 : [35, 50, 65, 80, 100][between(0, 4)]);
    await enrol(students[i].id, i === 0 ? 2 : between(2, 3), "manual", 0, i === 0 ? 100 : [0, 25, 50, 75, 100][between(0, 4)]);
  }

  const addExam = async (values: Pick<t.Exam, "title" | "description" | "duration" | "examType"> & Partial<t.Exam>, course: number) => {
    const [exam] = await db
      .insert(t.exams)
      .values({ ...values, courseId: courses[course].id, tenantId, createdBy: admin.id })
      .returning();
    return exam;
  };
  const addChoices = (examId: number, list: typeof PYTHON_QUIZ) =>
    db
      .insert(t.questions)
      .values(list.map((x, i) => ({ examId, text: x.q, options: x.options, correctOption: x.correct, order: i + 1 })))
      .returning();

  const written = await addExam(
    { title: "JavaScript mid-term", description: "Short written answers.", duration: 45, examType: "theory", batchId: batches[0].id }, 0,
  );
  const writtenQs = await db
    .insert(t.questions)
    .values(WRITTEN.map((x, i) => ({ examId: written.id, text: x.q, modelAnswer: x.a, order: i + 1 })))
    .returning();
  const python = await addExam(
    { title: "Python basics quiz", description: "Four quick questions.", duration: 15, examType: "mcq", batchId: batches[1].id }, 1,
  );
  const pythonQs = await addChoices(python.id, PYTHON_QUIZ);
  const layout = await addExam({ title: "Layout and forms test", description: "HTML and CSS, written answers.", duration: 40, examType: "theory", opensAt: ago(-3), closesAt: ago(-5) }, 0);
  await db.insert(t.questions).values([
    { examId: layout.id, text: "When would you use Grid instead of Flexbox?", order: 1 },
    { examId: layout.id, text: "Why does a form field need a label?", order: 2 },
  ]);
  const docker = await addExam({ title: "Docker basics test", description: "Images, containers and the Dockerfile.", duration: 20, examType: "mcq" }, 3);
  await addChoices(docker.id, DOCKER_QUIZ);

  for (let i = 0; i < students.length; i++) {
    const startedAt = ago(between(4, 9), between(0, 6));
    if (i % 2 === 0) {
      const reviewed = i < 6;
      await db.insert(t.examAttempts).values({
        userId: students[i].id, examId: written.id, startedAt, completedAt: new Date(+startedAt + 35 * 60000), maxScore: 30,
        answers: Object.fromEntries(writtenQs.map((q, n) => [q.id, WRITTEN[n].a])),
        score: reviewed ? between(20, 28) : null, reviewedAt: reviewed ? ago(2) : null,
        feedback: reviewed ? "Clear answers. Add a short code example to the second one next time." : null,
      });
    } else {
      const answers = pythonQs.map((q) => (random() < 0.75 ? q.correctOption! : (q.correctOption! + 1) % 4));
      await db.insert(t.examAttempts).values({
        userId: students[i].id, examId: python.id, startedAt, completedAt: new Date(+startedAt + 9 * 60000), maxScore: pythonQs.length,
        answers: Object.fromEntries(pythonQs.map((q, n) => [q.id, answers[n]])),
        score: pythonQs.filter((q, n) => q.correctOption === answers[n]).length,
      });
    }
  }

  // Lesson quizzes: optional, so they do not change anyone's course progress. A few students try twice.
  const quizzes: [string, number, typeof PYTHON_QUIZ][] = [["HTML and CSS quiz", 0, FLEXBOX_QUIZ], ["Python quick quiz", 1, PYTHON_QUIZ]];
  for (const [title, course, list] of quizzes) {
    const questions = list.map((x, i) => ({
      id: i + 1, text: x.q, options: x.options.map((text, n) => ({ id: n + 1, text, isCorrect: n === x.correct })),
    }));
    const [lesson] = await db
      .insert(t.lessons)
      .values({
        title, content: "", contentType: "quiz", moduleId: courses[course].lessons[0].moduleId, order: 9, duration: 10,
        isRequired: false, quizData: { questions },
      })
      .returning();
    await db.update(t.courses).set({ lessonCount: sql`${t.courses.lessonCount} + 1` }).where(sql`${t.courses.id} = ${courses[course].id}`);
    for (let i = course; i < students.length - 2; i += 2) {
      const tries = i % 3 === 0 ? 2 : 1;
      for (let n = 0; n < tries; n++) {
        const picked = list.map((x) => (random() < 0.55 + n * 0.3 ? x.correct : (x.correct + 1) % 4));
        await db.insert(t.quizAttempts).values({
          userId: students[i].id, lessonId: lesson.id, answers: picked.map((p) => p + 1), total: list.length,
          score: list.filter((x, k) => x.correct === picked[k]).length, submitKey: `demo-${lesson.id}-${n}`,
          completedAt: ago(8 - n * 3, between(0, 9)),
        });
      }
    }
  }

  const prices: [number, string, number, number][] = [
    [0, "full-stack-web-development", 4999, 7999], [1, "python-for-data-analysis", 1499, 2499],
    [2, "ui-ux-design-foundations", 999, 1999], [3, "cloud-and-devops-basics", 4999, 6999],
  ];
  for (const [index, slug, price, was] of prices) {
    const [pack] = await db
      .insert(t.packages)
      .values({
        tenantId, name: courses[index].title, slug, kind: "course", pricePaise: price * 100, originalPricePaise: was * 100,
        accessDays: 180, videoHours: COURSES[index].weeks * 3, courseDurationDays: COURSES[index].weeks * 7, accessFeatures: [], sortOrder: index + 1,
      })
      .returning();
    await db.insert(t.packageCourses).values({ packageId: pack.id, courseId: courses[index].id });
  }
  await db.insert(t.packages).values([
    { tenantId, name: "Flow", slug: "flow", kind: "plan", pricePaise: 49900, accessDays: 30, accessFeatures: ["exams", "certificate"], sortOrder: 5 },
    { tenantId, name: "Elite", slug: "elite", kind: "plan", pricePaise: 99900, accessDays: 30, accessFeatures: ["ai", "exams", "certificate"], sortOrder: 6 },
  ]);
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refused: NODE_ENV is production.");
  const { rows } = await db.execute(sql`select count(*)::int as n from users`);
  if (process.argv.includes("--reset")) {
    await db.execute(sql`
      truncate tenants, users, password_reset_tokens, courses, modules, lessons, enrollments, access_grants, module_overrides,
        exams, questions, exam_attempts, activity_logs, lesson_progress, quiz_attempts, certificates, batches, batch_courses,
        batch_enrollments, theme_templates, packages, package_courses, orders, assistant_usage, session restart identity`);
  } else if (Number(rows[0].n) > 0) {
    throw new Error("Refused: this database already has users. Add --reset to delete everything first.");
  }
  const password = process.env.DEMO_PASSWORD || `Demo-${randomBytes(9).toString("base64url")}`;
  await seed(password);
  console.log(`Demo data is ready. Password for every login: ${password}`);
  console.log("  Admin     demo_admin");
  console.log("  Student   student01 to student12");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
