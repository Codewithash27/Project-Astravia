/**
 * Questions a student asks the assistant about themselves ("which exam is next?", "mera progress kitna hai?").
 *
 * These are answered here from the LMS's own records, never by the AI, so a mark or an exam can't be made up.
 * Anything that isn't clearly about the student's own record returns null and goes to the course materials:
 * a wrong guess would hide a real answer, so the patterns are kept narrow.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { courses, enrollments, examAttempts, exams, lessonProgress, lessons, modules, certificates } from "@shared/schema";
import { examDate, examPhase } from "@shared/exam-window";
import { ASSISTANT } from "@shared/brand";
import { featureInfo, openFeatures, planFor, planLabel, plans, toSaved } from "@shared/plans";
import { db } from "./db";
import { assistantAllowance, assistantLimits } from "./assistant-limit";
import { featureGate, featuresByCourse } from "./feature-access";
import { moduleGate } from "./module-access";
import { offersFor } from "./payments";
import { storage } from "./storage";

export type OwnTopic = "exam" | "marks" | "progress" | "next" | "certificate" | "access" | "plan";

const SELF = /\b(my|mine|i|me|i'?ve|i'?m|mera|meri|mere|mujhe|mujhko|maine|mene|main|mai|mein|apna|apni|apne|hamara|hamare)\b|मेर[ािे]|मुझे|मैंने|मैं|अपन[ािे]|हमार[ािे]/i;
const EXAM = /\b(exams?|pariksha|eg[jz]aam|egzam)\b|परीक्षा|एग्ज़?ा?म|एक्ज़?ा?म|\b(my|next|upcoming|mera|agla|agli|open|pending) tests?\b|(मेरा|अगला) टेस्ट/i;
const WHEN_NEXT = /\b(next|upcoming|open|available|pending|left|due|when|any|kab|agla|agli|agle|baki|baaki|bacha|bache|kaun ?sa|konsa|date|dates|schedule|timing|tareekh|tarikh|tareek|taarikh)\b|कब|तारीख|तारीख़|अगल[ािे]|बाक[ीि]|कौन/i;
const MARKS = /\b(marks?|scores?|results?|grades?)\b|मार्क्स|स्कोर|रिज़?ल्ट|अंक|\bkitne (number|no)\b|कितने नंबर/i;
const PROGRESS = /\bprogress\b|प्रोग्रेस|प्रगति|\bhow (far|much) (have|did|am) i\b|\bhow am i doing\b|\bhow many lessons\b|\blessons? (are |is )?(left|remaining|baki|baaki)\b|\b(kitna|kitne|kitni)\b.{0,24}\b(complete|poora|pura|hua|hue|ho gaya|baki|baaki|bacha|bache|lessons?)\b|कितन[ािे].{0,24}(पूरा|हुआ|हुए|बाक[ीि]|बचा|बचे)/i;
const NEXT = /\bwhat (should|do|can) i (study|learn|do|read|watch) (next|now|today)\b|\b(my )?next lesson\b|\bwhere did i (stop|leave)\b|\b(agla|agli) lesson\b|\b(aage|ab|aaj) (kya|kaunsa) (padh\w*|kar\w*|seekh\w*)\b|अगला (लेसन|पाठ)|(आगे|अब|आज) क्या (पढ़|पढ|कर|सीख)/i;
const CERTIFICATE = /\bcertificates?\b|सर्टिफ़?िकेट|प्रमाण ?पत्र/i;
const ACCESS = /\b(access|validity|subscription|plan)\b|एक्सेस|वैलिडिटी|प्लान/i;

const PLAN = /\b(questions?|sawaa?l)\b.{0,20}\b(left|remaining|limit|bache|bacha|baki|baaki)\b.{0,12}\b(today|aaj)\b|\baaj\b.{0,20}\bsawaa?l\b.{0,12}\b(bache|baki|baaki)\b|\b(daily|question) limit\b|\b(plans?|subscription|membership)\b|प्लान|\belite\b|एलीट|\b(upgrade|downgrade)\b.*\b(spark|flow|course|account)\b|\b(spark|flow)\b.*\b(upgrade|spark|flow)\b|^(how (do|can) i )?upgrade\b( kaise| karna| karu\w*| kar\w*| hai| kya)*\W*$/i;
/** "plan" in a technical or study sense, not what the student bought. */
const OTHER_PLAN = /\b(execution|query|sql|study|lesson|project|test|marketing|business|career|terraform|apache|pyspark|rdd|control|data ?flow|explain|write|create|make|floor|recovery|backup|deployment|sprint)\b/i;

/** Asking to be taught or helped with something, even if it mentions "my exam" or "my score". */
const TEACH =
  /\b(explain|define|meaning of|summari[sz]e|quiz me|ask me|teach|example|write|create|build|implement|code|function|component|error|bug|fail\w*|debug|unit|api|model|f1|sql|ssl|tls|https|key|bar|css|html|how (do|can|should|to)|why|prepare|preparation|tips|questions?|important|topics?|syllabus|cover\w*|notes|difference|kaise|kyu|kyun|kyon|samjha\w*|taiyari|tayari)\b|समझा|कैसे|क्यों|तैयारी|सवाल|उदाहरण/i;

export function ownTopic(question: string): OwnTopic | null {
  const q = question.trim().replace(/\s+/g, " ");
  if (q.length > 120) return null;
  if (ACCESS.test(q) && SELF.test(q) && /\b(expires?|expiry|ends?|end date|valid\w*|kab tak|khatam|how long|until|till)\b|कब तक|खत्म|ख़त्म/i.test(q)) return "access";
  if (PLAN.test(q) && !OTHER_PLAN.test(q)) return "plan";
  if (NEXT.test(q) && !/\bafter\b/i.test(q)) return "next";
  if (TEACH.test(q)) return null;
  const self = SELF.test(q);
  if (MARKS.test(q) && (self || EXAM.test(q) || /\bkitne\b|कितने/i.test(q))) return "marks";
  if (EXAM.test(q) && (self || WHEN_NEXT.test(q))) return "exam";
  if (CERTIFICATE.test(q) && (self || /\b(kab|milega|milegi)\b|कब|मिलेगा/i.test(q))) return "certificate";
  if (PROGRESS.test(q) && (self || q.split(" ").length <= 7)) return "progress";
  return null;
}

/** Hindi or Hinglish question → the reply is in Hinglish too. */
const HINDI = /[\u0900-\u097F]|\b(mera|meri|mere|mujhe|maine|kab|kya|kitna|kitne|kitni|kaun ?sa|konsa|hai|hain|batao|bata|agla|agli|baki|baaki|aage|padh\w*|milega|mein|chahiye|lena|karna|badal\w*|karu\w*|kaise)\b/i;

/** Course questions use many more everyday words than the ones above. */
const HINGLISH = /\b(ek|bhai|dikhao|likho|banao|samjh\w*|kaise|kyun?|kyon|matlab|fark|farak|hota|hoti|hote|karo|karte|karta|karti|kaun|nahi|nahin|aur|chahiye|bataiye|bataye|kise|kisko|kaha|kahan|wala|wali)\b/i;

/** "hi" for Devanagari, "hinglish" for Hindi in Latin letters, undefined for English. */
export const questionLanguage = (question: string) =>
  /[\u0900-\u097F]/.test(question) ? "hi" : HINDI.test(question) || HINGLISH.test(question) ? "hinglish" : undefined;

type Person = { id: number; role: string; tenantId: number };

/** The student's own time zone if the browser sent a real one, else India's. */
export const knownZone = (zone: unknown) => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: String(zone) }).resolvedOptions().timeZone;
  } catch {
    return "Asia/Kolkata";
  }
};
const day = (d: Date) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const link = (label: string, to: string) => `[${label}](${to})`;

/** The reply to a question about the student's own record, or null when it isn't one. */
export async function answerAboutStudent(user: Person, question: string, courseId: number | null, timeZone?: unknown): Promise<string | null> {
  if (user.role !== "student") return null;
  const topic = ownTopic(question);
  if (!topic) return null;
  const hi = HINDI.test(question);
  const say = (english: string, hinglish: string) => (hi ? hinglish : english);

  if (topic === "plan") return aboutPlan(user, question, say);

  const active = await storage.getEnrollmentsByUser(user.id);
  if (!active.length) return null;
  const rows = await db
    .select({ id: courses.id, title: courses.title })
    .from(courses)
    .where(and(eq(courses.tenantId, user.tenantId), inArray(courses.id, active.map((e) => e.courseId))));
  const progressOf = new Map(active.map((e) => [e.courseId, e]));
  let mine = rows.map((c) => ({ ...c, enrollment: progressOf.get(c.id)! }));
  // "…in Cloud & DevOps Basics?" is about that course only; otherwise the course picked in the chat comes first.
  const named = mine.filter((c) => question.toLowerCase().includes(c.title.toLowerCase()));
  if (named.length) mine = named;
  mine.sort((a, b) => Number(b.id === courseId) - Number(a.id === courseId) || b.enrollment.progress - a.enrollment.progress);
  if (!mine.length) return null;
  const titleOf = new Map(mine.map((c) => [c.id, c.title]));
  const ids = mine.map((c) => c.id);

  if (topic === "exam" || topic === "marks") {
    const [papers, attempts, has] = await Promise.all([
      db.select().from(exams).where(and(eq(exams.tenantId, user.tenantId), inArray(exams.courseId, ids))).orderBy(asc(exams.id)),
      db.select().from(examAttempts).where(eq(examAttempts.userId, user.id)),
      featureGate(user, "exams"),
    ]);
    const attemptOf = new Map(attempts.map((a) => [a.examId, a]));

    if (topic === "marks") {
      const done = papers
        .map((exam) => ({ exam, attempt: attemptOf.get(exam.id) }))
        .filter((r) => r.attempt?.completedAt)
        .sort((a, b) => +b.attempt!.completedAt! - +a.attempt!.completedAt!);
      if (!done.length) return say("You haven't submitted an exam yet, so there are no marks to show.", "Aapne abhi tak koi exam submit nahi kiya hai, isliye marks nahi hain.");
      const lines = done.map(({ exam, attempt }) => {
        const a = attempt!;
        const checked = a.score != null && !!a.maxScore && (exam.examType === "mcq" || !!a.reviewedAt);
        const mark = checked
          ? `**${a.score}/${a.maxScore}** (${Math.round((a.score! / a.maxScore!) * 100)}%)`
          : a.reviewedAt
            ? say("checked, see the feedback", "check ho gaya, feedback dekhein")
            : say("not checked yet", "abhi check nahi hua");
        return `- ${exam.title}: ${mark}`;
      });
      return `${say("Your exam marks, newest first:", "Aapke exam ke marks, naye pehle:")}\n\n${lines.join("\n")}\n\n${link(say("See full results", "Poora result dekhein"), "/student/results")}`;
    }

    const todo = papers.filter((e) => e.acceptingResponses !== false && has(e.courseId) && !attemptOf.get(e.id)?.completedAt);
    const open = todo.filter((e) => examPhase(e) === "open");
    const soon = todo.filter((e) => examPhase(e) === "soon").sort((a, b) => +a.opensAt! - +b.opensAt!);
    const zone = knownZone(timeZone);
    const coming = soon.length
      ? `${say("Coming up:", "Aage aane wale exam:")}\n\n${soon
          .map((e) => `- **${e.title}** (${titleOf.get(e.courseId)}) · ${say(`opens ${examDate(e.opensAt!, zone)}`, `${examDate(e.opensAt!, zone)} ko khulega`)} · ${e.duration} min`)
          .join("\n")}`
      : "";
    open.sort((a, b) => Number(attemptOf.has(b.id)) - Number(attemptOf.has(a.id)) || ids.indexOf(a.courseId) - ids.indexOf(b.courseId));
    const without = mine.filter((c) => !has(c.id)).map((c) => c.title);
    const planNote = without.length
      ? `\n\n${say(`Exams aren't in your plan for ${without.join(", ")}.`, `${without.join(", ")} ke liye aapke plan mein exam nahi hai.`)}`
      : "";
    if (!open.length) {
      const sent = papers.filter((e) => attemptOf.get(e.id)?.completedAt).length;
      const past = sent ? say(` You've submitted ${sent} so far.`, ` Ab tak aap ${sent} de chuke hain.`) : "";
      return say("No exam is open for you right now.", "Abhi aapke liye koi exam khula nahi hai.") + past + (coming && `\n\n${coming}`) + planNote;
    }
    const lines = open.map((e) => {
      const kind = e.examType === "mcq" ? "MCQ" : say("written", "likhit");
      const started = attemptOf.has(e.id) ? say(" · started, not submitted", " · shuru kiya hai, submit nahi kiya") : "";
      const last = e.closesAt ? say(` · start by ${examDate(e.closesAt, zone)}`, ` · ${examDate(e.closesAt, zone)} tak shuru karein`) : "";
      return `- **${e.title}** (${titleOf.get(e.courseId)}) · ${kind} · ${e.duration} min${last}${started}`;
    });
    const head =
      open.length === 1
        ? say("One exam is open for you now:", "Aapke liye abhi ek exam khula hai:")
        : say(`${open.length} exams are open for you now:`, `Aapke liye abhi ${open.length} exam khule hain:`);
    const note = soon.length || open.some((e) => e.closesAt)
      ? say("You get one attempt, so start when you're ready.", "Mauka ek hi milta hai, isliye taiyar hokar shuru karein.")
      : say("There's no fixed date, but you get one attempt, so start when you're ready.", "Koi tay tareekh nahi hai, par mauka ek hi milta hai, isliye taiyar hokar shuru karein.");
    return `${head}\n\n${lines.join("\n")}\n\n${coming && `${coming}\n\n`}${note} ${link(say("Go to exams", "Exam page kholein"), "/student/upcoming-exams")}${planNote}`;
  }

  if (topic === "access") {
    const lines = mine.map((c) => {
      const until = c.enrollment.accessExpiresAt;
      return `- **${c.title}**: ${until ? say(`open until ${day(until)}`, `${day(until)} tak khula hai`) : say("no end date", "koi aakhri tareekh nahi")}`;
    });
    return `${say("Your course access:", "Aapke course ka access:")}\n\n${lines.join("\n")}\n\n${say("Your plan is shown on each course in", "Aapka plan har course par yahan dikhta hai:")} ${link("My Courses", "/student/my-courses")}`;
  }

  if (topic === "certificate") {
    const [included, issued] = await Promise.all([
      featureGate(user, "certificate"),
      db.select().from(certificates).where(eq(certificates.userId, user.id)),
    ]);
    const have = new Map(issued.map((c) => [c.courseId, c]));
    const lines = mine.map((c) => {
      const cert = have.get(c.id);
      const state = cert?.revokedAt
        ? say("withdrawn, please ask your institute", "wapas liya gaya hai, institute se poochein")
        : cert || (c.enrollment.completedAt && included(c.id))
          ? say("ready to download", "taiyar hai, download kar sakte hain")
          : !included(c.id)
            ? say("not in your plan", "aapke plan mein nahi hai")
            : say(`you're at ${c.enrollment.progress}%, it comes at 100%`, `aap ${c.enrollment.progress}% par hain, 100% par milega`);
      return `- **${c.title}**: ${state}`;
    });
    return `${lines.join("\n")}\n\n${link(say("Open certificates", "Certificates kholein"), "/student/certificates")}`;
  }

  // Progress and the next lesson both need the lessons each student can open, in order.
  const steps = await Promise.all(
    mine.map(async (c) => {
      const [all, done, canOpen] = await Promise.all([
        db
          .select({ id: lessons.id, title: lessons.title, moduleId: modules.id, module: modules.title })
          .from(lessons)
          .innerJoin(modules, eq(modules.id, lessons.moduleId))
          .where(eq(modules.courseId, c.id))
          .orderBy(asc(modules.order), asc(modules.id), asc(lessons.order), asc(lessons.id)),
        db
          .select({ id: lessonProgress.lessonId })
          .from(lessonProgress)
          .where(and(eq(lessonProgress.userId, user.id), eq(lessonProgress.courseId, c.id))),
        moduleGate(user.id, c.id),
      ]);
      const finished = new Set(done.map((d) => d.id));
      const left = all.filter((l) => canOpen(l.moduleId) && !finished.has(l.id));
      return { ...c, left: left.length, next: c.enrollment.progress >= 100 ? undefined : left[0] };
    }),
  );

  if (topic === "next") {
    const todo = steps.filter((c) => c.next);
    if (!todo.length) return say("You've finished every lesson that's open to you. Well done!", "Aapne apne saare khule lessons poore kar liye hain. Shabaash!");
    const lines = todo.map((c) => `- **${c.next!.title}** · ${c.next!.module} · ${link(c.title, `/student/my-courses/${c.id}`)}`);
    return `${say(todo.length === 1 ? "Your next lesson:" : "Your next lesson in each course:", todo.length === 1 ? "Aapka agla lesson:" : "Har course mein aapka agla lesson:")}\n\n${lines.join("\n")}`;
  }

  const count = /lessons?|लेसन|पाठ/i.test(question);
  const lines = steps.map((c) => {
    const next = !c.next
      ? c.enrollment.progress >= 100
        ? say("finished", "poora ho gaya")
        : ""
      : say(`next: ${c.next.title}`, `agla: ${c.next.title}`);
    const left = count && c.next ? say(`${c.left} ${c.left === 1 ? "lesson" : "lessons"} left`, `${c.left} lessons baaki`) : "";
    return `- ${[`**${c.title}**: ${c.enrollment.progress}%`, left, next].filter(Boolean).join(" · ")}`;
  });
  return `${say("Here's where you are:", "Aap abhi yahan tak pahunche hain:")}\n\n${lines.join("\n")}`;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

/** What each course's plan includes, and what a bigger one would add and cost this student. */
async function aboutPlan(user: Person, question: string, say: (english: string, hinglish: string) => string) {
  const [have, offers] = await Promise.all([featuresByCourse(user.id), offersFor(user)]);
  const all = await storage.getCoursesByTenant(user.tenantId);
  const titleOf = new Map(all.map((c) => [c.id, c.title]));
  const parts: string[] = [];
  const [limits, allowance] = await Promise.all([assistantLimits(user.tenantId), assistantAllowance(user)]);

  const lines = Array.from(have, ([courseId, set]) => {
    const saved = toSaved(Array.from(set));
    const extras = openFeatures(saved).filter((f) => f !== "ai");
    const includes = [say("Videos and notes", "Videos aur notes"), ...extras.map((f) => featureInfo[f].label)].join(", ");
    const missing = plans[plans.length - 1].features.filter((f) => f !== "ai" && !set.has(f)).map((f) => featureInfo[f].label);
    return (
      `- **${titleOf.get(courseId)}** · ${planLabel(saved) || plans[0].label}: ${includes}` +
      (missing.length ? say(`. Not included: ${missing.join(", ")}`, `. Shaamil nahi: ${missing.join(", ")}`) : "")
    );
  });
  if (lines.length) {
    parts.push(
      `${say("Your plan:", "Aapka plan:")}\n\n${lines.join("\n")}\n\n` +
        say(`${allowance.left} of ${allowance.limit} ${ASSISTANT} questions left today.`, `Aaj ${allowance.limit} mein se ${allowance.left} ${ASSISTANT} sawaal baaki hain.`),
    );
  }

  const better = offers.filter((o) => o.pkg.kind === "plan" && !o.own.needsCourse && o.own.adds.length > 0);
  // The list of plans, unless the upgrade options below already say what each one adds.
  if (!lines.length || /\b(plans|compare|difference)\b/i.test(question) || (!better.length && /\b(spark|flow|elite)\b/i.test(question))) {
    parts.push(`${say("The plans:", "Saare plans:")}\n\n${plans.map((p) => `- **${p.label}**: ${p.hint} · ${say(`${limits[p.id]} questions a day`, `roz ${limits[p.id]} sawaal`)}`).join("\n")}`);
  }

  if (lines.length) {
    if (better.length) {
      const options = better.map(({ pkg, own }) => {
        const adds = own.adds.map((f) => featureInfo[f].label).join(", ");
        const price = own.upgrade
          ? `**${rupees(own.upgrade.pricePaise)}** ${say(`(the ${rupees(own.upgrade.creditPaise)} you paid is taken off, same end date)`, `(aapke diye ${rupees(own.upgrade.creditPaise)} kam karke, aakhri tareekh wahi rahegi)`)}`
          : `**${rupees(pkg.pricePaise)}**${pkg.accessDays ? say(` for ${pkg.accessDays} days`, `, ${pkg.accessDays} din ke liye`) : ""}`;
        return `- ${pkg.name}: ${price} · ${say("adds", "judega")} ${adds}`;
      });
      parts.push(`${say("You can move up to:", "Aap ye le sakte hain:")}\n\n${options.join("\n")}\n\n${say("Your progress stays as it is.", "Aapki progress waisi hi rahegi.")} ${link(say("See the plans", "Plans dekhein"), "/student/shop?tab=features")}`);
    } else if (Array.from(have.values()).every((set) => planFor(toSaved(Array.from(set)))?.id === "premium")) {
      parts.push(say("That's the fullest plan, so there's nothing to upgrade.", "Ye sabse bada plan hai, isliye upgrade ki zaroorat nahi."));
    } else {
      parts.push(say("No bigger plan is on sale right now. Please ask your institute.", "Abhi koi bada plan bikri mein nahi hai. Apne institute se poochein."));
    }
  } else if (offers.some((o) => o.courseIds.length)) {
    parts.push(link(say("See courses and prices", "Course aur daam dekhein"), "/student/shop"));
  }
  return parts.join("\n\n");
}
