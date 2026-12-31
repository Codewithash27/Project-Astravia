import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Check, Eye, EyeOff } from "lucide-react";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Card } from "@/components/dashboard/student-cards";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { DetailsForm, MIN_PASSWORD, PhotoButton } from "@/components/profile/account-parts";
import { average, day, ExamScores, LessonDays, percentOf, ProgressFace, type Attempt } from "@/components/students/profile-parts";
import { useAuth } from "@/hooks/use-auth";
import { useShop } from "@/hooks/use-shop";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { ASSISTANT } from "@shared/brand";
import { featureInfo, plans } from "@shared/plans";

type Enrollment = { id: number; enrolledAt: string; progress: number; course: { id: number } | null };
type Log = { activityType: string; resourceId: number | null; timestamp: string };

const Page = ({ children }: { children: ReactNode }) => <DashboardLayout><div className="hm">{children}</div></DashboardLayout>;

function PasswordCard() {
  const { user, updateProfileMutation: update } = useAuth();
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const saving = update.isPending && !!update.variables?.password;
  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ password }, { onSuccess: () => { setPassword(""); setShown(false); } });
  };
  return (
    <Card className="me-pw">
      <form onSubmit={save}>
        <input type="text" name="username" autoComplete="username" value={user!.username} readOnly hidden />
        <label htmlFor="new-password">New password</label>
        <div className="box">
          <input id="new-password" autoFocus={new URLSearchParams(window.location.search).get("tab") === "security"} type={shown ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} minLength={MIN_PASSWORD} autoComplete="new-password" aria-describedby="new-password-rule" />
          <button type="button" aria-label={shown ? "Hide password" : "Show password"} title={shown ? "Hide" : "Show"} onClick={() => setShown(!shown)}>{shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</button>
        </div>
        <div className="end">
          <span id="new-password-rule">At least {MIN_PASSWORD} characters</span>
          <button type="submit" className="hm-btn" disabled={password.length < MIN_PASSWORD || update.isPending}>{saving ? "Changing..." : "Change"}</button>
        </div>
      </form>
    </Card>
  );
}

/** What the student's plan opens. */
function PlanCard() {
  const { data: shop, isLoading } = useShop();
  const { hasExtra } = useStudentFeatures();
  const plan = plans.find((p) => p.id === shop?.current);
  if (isLoading) return <Card className="me-plan hm-wait">{null}</Card>;
  if (!shop || !plan) return <Card className="me-plan"><h2>Your plan</h2><p>It shows here once you have a course.</p></Card>;
  const opens = [
    "Videos and notes",
    ...plan.features.filter((f) => f !== "ai").map((f) => featureInfo[f].label),
    `${shop.plans.find((p) => p.id === plan.id)?.questions} ${ASSISTANT} questions a day`,
  ];
  return (
    <Card className="me-plan">
      <h2>Open for you</h2>
      <ul>{opens.map((label) => <li key={label}><span aria-hidden><Check /></span>{label}</li>)}</ul>
      {hasExtra(plan.features) ? <p>Some courses include more. See <Link href="/student/my-courses">My courses</Link>.</p> : null}
      {shop.plans.some((p) => p.offer && !p.offer.blocked) ? <Link href="/student/shop?tab=features" className="hm-btn">See other plans</Link> : null}
    </Card>
  );
}

export default function StudentProfile() {
  const { user } = useAuth();
  const { data: shop } = useShop();
  const signedIn = { enabled: !!user };
  const enrolled = useQuery<Enrollment[]>({ queryKey: ["/api/enrollments/user"], ...signedIn });
  const tried = useQuery<Attempt[]>({ queryKey: ["/api/exam-attempts/user"], ...signedIn });
  const logs = useQuery<Log[]>({ queryKey: ["/api/activity-logs/user"], ...signedIn });
  const exams = useQuery<{ id: number; title: string; examType: string }[]>({ queryKey: ["/api/exams"], ...signedIn });
  const certs = useQuery<{ certificates?: { revokedAt: string | null }[] }>({ queryKey: ["/api/certificates/mine"], ...signedIn });

  const parts = [enrolled, tried, exams, logs, certs];
  if (!user || parts.some((p) => p.isLoading)) {
    return <Page><div className="sp me" aria-busy><div className="sp-hero hm-wait" /><Card className="hm-wait">{null}</Card><Card className="sp-ex hm-wait">{null}</Card><Card className="me-plan hm-wait">{null}</Card></div></Page>;
  }

  const name = `${user.firstName} ${user.lastName}`.trim();
  const courses = (enrolled.data ?? []).filter((e) => e.course);
  const progress = courses.length ? average(courses.map((c) => Number(c.progress) || 0)) : null;
  const since = courses.map((c) => c.enrolledAt).sort()[0];
  // The attempts come without their exam.
  const attempts = (tried.data ?? []).map((a) => ({ ...a, exam: a.exam ?? exams.data?.find((e) => e.id === a.examId) })).sort((a, b) => +new Date(b.startedAt) - +new Date(a.startedAt));
  const scores = attempts.flatMap((a) => percentOf(a) ?? []);
  const certificates = (certs.data?.certificates ?? []).filter((c) => !c.revokedAt).length;
  // A lesson opened and finished again still counts once, on the first day.
  const first = new Map<number | null, string>();
  for (const l of logs.data ?? []) {
    if (l.activityType !== "lesson_complete") continue;
    const had = first.get(l.resourceId);
    if (!had || +new Date(l.timestamp) < +new Date(had)) first.set(l.resourceId, l.timestamp);
  }
  const lessons = Array.from(first.values());
  const plan = plans.find((p) => p.id === shop?.current);
  const failed = parts.filter((p) => p.isError);

  return (
    <Page>
      <div className="sp me">
        <section className="sp-hero" aria-label={name}>
          <MobileMenuButton />
          <ProgressFace name={name} photo={user.profilePhoto} percent={progress}><PhotoButton /></ProgressFace>
          <div className="sp-who">
            <h1>{name}</h1>
            <p><span>@{user.username}</span></p>
            {since ? <div className="sp-tags"><span>Learning since {day(since, new Date(since).getFullYear() !== new Date().getFullYear())}</span></div> : null}
          </div>
          <div className="sp-nums">
            {enrolled.isError ? null : <div><b>{courses.length}</b><span>{courses.length === 1 ? "course" : "courses"}</span></div>}
            {scores.length ? <div><b>{average(scores)}%</b><span>exam average</span></div> : null}
            {certs.isError ? null : <div><b>{certificates}</b><span>{certificates === 1 ? "certificate" : "certificates"}</span></div>}
          </div>
          {plan ? (
            <div className="sp-plan">
              <PlanEmblem plan={plan.id} size={112} />
              <b>{plan.label}</b>
              <small>{shop!.currentUntil ? `until ${day(shop!.currentUntil)}` : plan.id === "basic" ? "comes with your course" : "with your courses"}</small>
            </div>
          ) : null}
        </section>

        <DetailsForm />
        <Card className="sp-ex">
          <h2>Exam scores</h2>
          {tried.isError || exams.isError ? <div className="sp-none">Your exams did not load<button type="button" className="hm-btn" onClick={() => failed.forEach((p) => p.refetch())}>Try again</button></div> : <ExamScores attempts={attempts} />}
        </Card>
        <PlanCard />
        <Card className="sp-act">
          {logs.isError ? <div className="sp-none">Your lessons did not load<button type="button" className="hm-btn" onClick={() => failed.forEach((p) => p.refetch())}>Try again</button></div> : (
            <>
              <p><b>{lessons.length}</b>{lessons.length === 1 ? "lesson" : "lessons"} finished</p>
              <LessonDays lessons={lessons} />
            </>
          )}
        </Card>
        <PasswordCard />
      </div>
    </Page>
  );
}
