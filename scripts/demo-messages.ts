/** Invented announcements, notifications and discussions for the demo data (used by seed-demo.ts). */
import { eq } from "drizzle-orm";
import { db } from "../server/db";
import * as t from "../shared/schema";

type Demo = {
  tenantId: number;
  admin: number;
  trainer: number;
  trainer2: number;
  /** Full Stack, Data Analyst, System Design, Generative AI. */
  courses: number[];
  batches: { fullStack: number; data: number };
  /** In login order. `courses` and `batch` are places in the course list. */
  students: { id: number; courses: number[]; batch?: number }[];
};

const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000);

export async function addDemoMessages({ tenantId, admin, trainer, trainer2, courses, batches, students }: Demo) {
  const everyone = students.map((s) => s.id);
  const inBatch = (course: number) => students.filter((s) => s.batch === course).map((s) => s.id);
  const inCourse = (course: number) => students.filter((s) => s.courses.includes(course)).map((s) => s.id);

  const announce = async (
    a: { title: string; body: string; audience: "all" | "batch" | "course"; targetId: number | null; createdBy: number }, to: number[], at: Date, readers: number,
  ) => {
    const [row] = await db.insert(t.announcements).values({ ...a, tenantId, createdAt: at }).returning();
    await db.insert(t.notifications).values(
      // The first student stays unread, so the demo login has something new to open
      to.map((userId, i) => ({
        userId, kind: "announcement" as const, title: a.title, body: a.body, announcementId: row.id, createdAt: at,
        readAt: i > 0 && i <= readers ? new Date(+at + i * 40 * 60_000) : null,
      })),
    );
  };
  await announce(
    { title: "Holiday on 26 January", body: "There is no class on Republic Day. Recorded lessons stay open, and classes start again the next day at the usual time.", audience: "all", targetId: null, createdBy: admin },
    everyone, ago(3, 2), 7,
  );
  await announce(
    { title: "Bring the sales sheet on Thursday", body: "We clean it together in Excel and then ask the same questions in SQL.\nKeep the file as it is, please do not fix anything yet.", audience: "batch", targetId: batches.data, createdBy: trainer2 },
    inBatch(1), ago(1, 4), 2,
  );
  await announce(
    { title: "React test opens this week", body: "Two written questions, 40 minutes. Read the lesson on state once more before you start.", audience: "batch", targetId: batches.fullStack, createdBy: trainer },
    inBatch(0), ago(0, 5), 1,
  );
  await announce(
    { title: "Doubt session for Generative AI", body: "Saturday, 11 am. Bring one prompt that did not work for you.", audience: "course", targetId: courses[3], createdBy: trainer2 },
    inCourse(3), ago(0, 3), 2,
  );

  const ask = async (
    courseId: number, userId: number, title: string, body: string, at: Date,
    replies: { userId: number; body: string; at: Date; answer?: boolean }[],
  ) => {
    const lastActivityAt = replies.length ? replies[replies.length - 1].at : at;
    const [thread] = await db.insert(t.forumThreads).values({ courseId, userId, title, body, createdAt: at, lastActivityAt }).returning();
    for (const { answer, at: createdAt, ...reply } of replies) {
      const [row] = await db.insert(t.forumReplies).values({ ...reply, threadId: thread.id, createdAt }).returning();
      if (answer) await db.update(t.forumThreads).set({ answerId: row.id }).where(eq(t.forumThreads.id, thread.id));
    }
    const last = replies[replies.length - 1];
    if (last && last.userId !== userId) {
      const teacher = last.userId === trainer || last.userId === trainer2;
      await db.insert(t.notifications).values({
        userId, kind: "reply", title: teacher ? "Your teacher replied to your question" : "There is a new reply to your question", body: title,
        link: `/discussions/${thread.id}`, createdAt: last.at,
      });
    }
  };
  const [aditya, rutuja, omkar, sayali, prathamesh, vaishnavi, sagar, pallavi, tejas] = everyone;
  const [fs, da, sd, ai] = courses;
  await ask(
    fs, aditya, "Why does align-items: center do nothing?",
    "I set display: flex and align-items: center on the wrapper, but the card still sits at the top of the page.", ago(2, 6),
    [
      { userId: vaishnavi, body: "Does the wrapper have a height? Mine did the same until I gave it one.", at: ago(2, 4) },
      { userId: trainer, body: "Right. A flex container is only as tall as its content, so there is no spare space to centre in. Add min-height: 100vh to the wrapper.", at: ago(2, 2), answer: true },
    ],
  );
  await ask(
    fs, omkar, "When do I use let and when const?",
    "Both seem to work in my exercises. Is there a rule for picking one?", ago(1, 7),
    [{ userId: aditya, body: "I use const everywhere and change it to let only when the value has to change later.", at: ago(1, 5) }],
  );
  await ask(
    da, pallavi, "VLOOKUP gives #N/A but the name is there",
    "I can see the same city name in both sheets. The formula still says it is not found.", ago(1, 3),
    [
      { userId: rutuja, body: "Check for a space at the end of the name. TRIM fixed it for me.", at: ago(1, 2) },
      { userId: pallavi, body: "That was it, there was a space in the second sheet. Thank you!", at: ago(1, 1) },
    ],
  );
  await ask(
    da, sayali, "Average or median for salaries?",
    "Two people in the list earn far more than the rest, and the average looks too high.", ago(6, 2),
    [{ userId: trainer2, body: "Use the median here. It is the middle person, so two large salaries hardly move it. Show the average only if someone asks for the total cost.", at: ago(5, 22), answer: true }],
  );
  await ask(
    sd, prathamesh, "Do I need sharding for 50,000 users?",
    "I am preparing for an interview and I am not sure when to bring it up.", ago(0, 9),
    [{ userId: sagar, body: "Work out the load first. 50,000 users is usually one database with a read copy. I would say that, and then name the point where sharding starts to make sense.", at: ago(0, 6) }],
  );
  await ask(
    ai, tejas, "The model makes up page numbers",
    "I ask it to answer from my PDF and give the page. The answer is right but the page is often wrong.", ago(0, 4), [],
  );
}
