import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { ArrowLeft, AtSign, Cake, Copy, Eye, EyeOff, Flag, GraduationCap, KeyRound, Mail, School, User } from "lucide-react";
import { CourseCover } from "@/components/courses/course-cover";
import { ModuleAccessDialog, moduleSummary, type CourseModule, type ModuleMode } from "@/components/courses/module-access-dialog";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Card } from "@/components/dashboard/student-cards";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { average, day, ExamScores, LessonDays, percentOf, ProgressFace, type Attempt } from "@/components/students/profile-parts";
import { Segments, type StudentRow } from "@/components/students/student-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { plans } from "@shared/plans";

type Account = {
  id: number; username: string; firstName: string; lastName: string; email: string; mobileNumber: string | null; gender?: string | null;
  dateOfBirth: string | null; profilePhoto?: string | null; educationLevel: string | null; schoolCollege: string | null; yearOfStudy: string | null;
};
type Enrollment = {
  id: number; courseId: number; enrolledAt: string; completedAt: string | null; progress: number;
  course?: { id: number; title: string; thumbnail: string | null };
};
type Batch = { id: number; name: string; startDate: string; batchTime: string };
type ModuleRule = { courseId: number; paid: boolean; inherited: number[] | null; allowed: number[] | null; mode: ModuleMode; modules: CourseModule[] };

/** Asks first, then shows the new password this one time. */
function ResetPasswordDialog({ student, open, onClose }: { student: Account; open: boolean; onClose: () => void }) {
  const [password, setPassword] = useState<string | null>(null);
  const [shown, setShown] = useState(true);
  const reset = useMutation({
    mutationFn: async () => (await (await apiRequest("POST", `/api/admin/users/${student.id}/reset-password`)).json()) as { tempPassword: string },
    onSuccess: (data) => setPassword(data.tempPassword),
    onError: (error: Error) => toast({ title: "Reset failed", description: error.message, variant: "destructive" }),
  });
  const close = () => {
    if (reset.isPending) return;
    onClose();
    setPassword(null);
    setShown(true);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password!);
      toast({ title: "Password copied", description: "Pass it on to the student privately." });
    } catch {
      setShown(true);
      toast({ title: "Could not copy", description: "Select the password and copy it yourself.", variant: "destructive" });
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="hm-dlg max-w-md border-ui-veil/10 bg-ui-card text-ui-ink">
        <DialogHeader className="text-left">
          <DialogTitle>{password ? "New password" : `Reset ${student.firstName}'s password?`}</DialogTitle>
          <DialogDescription className="text-ui-dim">
            {password ? "Shown only once. The student sets their own password at the next sign in." : "The password they use now stops working right away. You get a new one to pass on."}
          </DialogDescription>
        </DialogHeader>
        {password ? (
          <div className="sp-pass">
            <input type={shown ? "text" : "password"} value={password} readOnly aria-label="New password" />
            <button type="button" aria-label={shown ? "Hide password" : "Show password"} title={shown ? "Hide" : "Show"} onClick={() => setShown(!shown)}>{shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</button>
            <button type="button" aria-label="Copy password" title="Copy" onClick={copy}><Copy aria-hidden /></button>
          </div>
        ) : null}
        <DialogFooter className="sp-dlg-end">
          {password ? (
            <button type="button" className="go" onClick={close}>Done</button>
          ) : (
            <>
              <button type="button" onClick={close} disabled={reset.isPending}>Cancel</button>
              <button type="button" className="go" onClick={() => reset.mutate()} disabled={reset.isPending}>{reset.isPending ? "Resetting..." : "Reset now"}</button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const Page = ({ children }: { children: ReactNode }) => <DashboardLayout><div className="hm">{children}</div></DashboardLayout>;

export default function StudentDetailsPage() {
  const studentId = parseInt(useParams<{ id: string }>().id);
  const queryClient = useQueryClient();
  const [resetting, setResetting] = useState(false);
  const [moduleCourseId, setModuleCourseId] = useState<number | null>(null);

  const enabled = !!studentId;
  const account = useQuery<Account>({ queryKey: [`/api/users/${studentId}`], enabled });
  const enrolled = useQuery<Enrollment[]>({ queryKey: [`/api/enrollments/user/${studentId}`], enabled });
  const tried = useQuery<Attempt[]>({ queryKey: [`/api/exam-attempts/user/${studentId}`], enabled });
  const inBatch = useQuery<{ batchId: number; status: string }[]>({ queryKey: [`/api/batch-enrollments/user/${studentId}`], enabled });
  const allBatches = useQuery<Batch[]>({ queryKey: ["/api/batches"] });
  const finished = useQuery<string[]>({ queryKey: [`/api/admin/students/${studentId}/lessons`], enabled });
  // The plan and the payments, from the same list as the Students page.
  const { data: rows } = useQuery<StudentRow[]>({ queryKey: ["/api/admin/students"] });
  const { data: moduleRules = [] } = useQuery<ModuleRule[]>({ queryKey: [`/api/admin/students/${studentId}/modules`], enabled });

  const moduleRule = moduleRules.find((r) => r.courseId === moduleCourseId);
  const moduleMutation = useMutation({
    mutationFn: async ({ courseId, mode, ids }: { courseId: number; mode: ModuleMode; ids: number[] }) =>
      apiRequest("PUT", `/api/admin/students/${studentId}/modules`, { courseId, mode, ...(mode === "pick" ? { moduleIds: ids } : {}) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [`/api/admin/students/${studentId}/modules`] }),
        queryClient.invalidateQueries({ queryKey: [`/api/enrollments/user/${studentId}`] }),
      ]);
      setModuleCourseId(null);
      toast({ title: "Module access saved", description: "It applies to this student right away." });
    },
    onError: (error: Error) => toast({ title: "Could not save", description: error.message, variant: "destructive" }),
  });

  const parts = [account, enrolled, tried, inBatch, allBatches, finished];
  const student = account.data;
  if (parts.some((p) => p.isLoading)) {
    return <Page><div className="sp" aria-busy><div className="sp-hero hm-wait" /><Card className="sp-courses hm-wait">{null}</Card><Card className="sp-ex hm-wait">{null}</Card><Card className="sp-det hm-wait">{null}</Card></div></Page>;
  }
  if (!student || parts.some((p) => p.isError)) {
    const gone = !student && !/^5|fetch/i.test(account.error?.message ?? "");
    return (
      <Page>
        <MobileMenuButton />
        <Card className="hm-note">
          <h2>{gone ? "Student not found" : "The student did not load"}</h2>
          <p>{gone ? "The account may have been removed, or the link is wrong." : "Check your connection and try again."}</p>
          {gone ? <Link href="/admin/students" className="hm-btn">Back to students</Link> : <button type="button" className="hm-btn" onClick={() => parts.forEach((p) => p.isError && p.refetch())}>Try again</button>}
        </Card>
      </Page>
    );
  }

  const name = `${student.firstName} ${student.lastName}`.trim();
  const row = rows?.find((r) => r.id === studentId);
  const plan = row?.plan;
  // The course they are still busy with comes first.
  const courses = (enrolled.data ?? []).filter((e) => e.course).sort((a, b) => Number(a.progress >= 100) - Number(b.progress >= 100));
  const progress = courses.length ? average(courses.map((c) => c.progress)) : null;
  const since = courses.map((c) => c.enrolledAt).sort()[0];
  const done = courses.filter((c) => c.completedAt).length;
  const attempts = [...(tried.data ?? [])].sort((a, b) => +new Date(b.startedAt) - +new Date(a.startedAt));
  const scores = attempts.flatMap((a) => percentOf(a) ?? []);
  const batches = (allBatches.data ?? []).filter((b) => inBatch.data?.some((e) => e.batchId === b.id && e.status !== "dropped"));
  const lessons = finished.data ?? [];
  const facts = [
    { icon: Cake, label: "Born", value: student.dateOfBirth ? day(student.dateOfBirth, true) : null },
    { icon: User, label: "Gender", value: student.gender },
    { icon: AtSign, label: "Username", value: student.username },
    { icon: GraduationCap, label: "Education", value: student.educationLevel },
    { icon: School, label: "College", value: student.schoolCollege },
    { icon: Flag, label: "Year", value: student.yearOfStudy },
  ].filter((f) => f.value);

  return (
    <Page>
      <div className="sp">
        <section className="sp-hero" aria-label={name}>
          <MobileMenuButton />
          <Link href="/admin/students" className="sp-gl sp-back" aria-label="Back to students" title="Back to students"><ArrowLeft aria-hidden /></Link>
          <ProgressFace name={name} photo={student.profilePhoto} percent={progress} />
          <div className="sp-who">
            <h1>{name}</h1>
            <p><span>{student.email}</span>{student.mobileNumber ? <a href={`tel:${student.mobileNumber}`}>{student.mobileNumber}</a> : null}</p>
            <div className="sp-tags">
              {since ? <span>Student since {day(since, new Date(since).getFullYear() !== new Date().getFullYear())}</span> : null}
              {done ? <span>{done} finished</span> : null}
            </div>
          </div>
          <div className="sp-nums">
            {scores.length ? <div><b>{average(scores)}%</b><span>exam average</span></div> : null}
            {row ? <div><b>₹{row.paid.toLocaleString("en-IN")}</b><span>paid online</span></div> : null}
          </div>
          {plan ? (
            <div className="sp-plan">
              <PlanEmblem plan={plan.id} size={112} />
              <b>{plans.find((p) => p.id === plan.id)!.label}</b>
              <small>{plan.until ? `until ${day(plan.until)}` : "with the course"}</small>
            </div>
          ) : null}
          <div className="sp-do">
            <a className="sp-gl" href={`mailto:${student.email}`} aria-label={`Send ${student.firstName} an email`} title="Send an email"><Mail aria-hidden /></a>
            <button type="button" className="sp-gl" aria-label="Reset password" title="Reset password" onClick={() => setResetting(true)}><KeyRound aria-hidden /></button>
          </div>
        </section>

        <Card className={cn("sp-courses", courses.length === 1 && "one")}>
          <h2>Courses</h2>
          {courses.length ? (
            <div className="sp-cs">
              {courses.map((e) => {
                const rule = moduleRules.find((r) => r.courseId === e.courseId);
                const open = rule?.modules.length ? moduleSummary(rule.allowed, rule.modules) : null;
                return (
                  <article key={e.id} className="sp-c">
                    <Link href={`/admin/courses/${e.courseId}/progress`} className="im" aria-label={`Progress in ${e.course!.title}`}><CourseCover course={e.course!} /></Link>
                    <h3 title={e.course!.title}>{e.course!.title}</h3>
                    <div className="sp-lane"><Segments percent={e.progress} parts={20} />{e.progress}%</div>
                    <div className="sp-mod">
                      <span>{e.completedAt ? `Finished ${day(e.completedAt)}` : `Started ${day(e.enrolledAt)}`}</span>
                      {!open ? null : rule!.paid ? <span>{open}</span> : <button type="button" title="Change modules" aria-label={`Change modules for ${e.course!.title}`} onClick={() => setModuleCourseId(e.courseId)}>{open}</button>}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : <div className="sp-none"><GraduationCap aria-hidden />No course yet</div>}
        </Card>

        <Card className="sp-ex"><h2>Exam scores</h2><ExamScores attempts={attempts} /></Card>

        <Card className="sp-det">
          <h2>Details</h2>
          <dl>{facts.map((f) => <div key={f.label}><span aria-hidden><f.icon /></span><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
        </Card>

        <Card className="sp-act">
          <p><b>{lessons.length}</b>{lessons.length === 1 ? "lesson" : "lessons"} finished</p>
          <LessonDays lessons={lessons} />
        </Card>

        <Card className={cn("sp-bt", batches.length > 1 && "many")}>
          {batches.length ? batches.map((b) => {
            const [time, half] = b.batchTime.split(" ");
            return (
              <Link key={b.id} href={`/admin/batches/${b.id}`}>
                <span className="clock"><b>{time.replace(/^0/, "")}</b>{half}</span>
                <span><strong>{b.name}</strong>Batch since {day(b.startDate)}</span>
              </Link>
            );
          }) : <div><span className="clock"><User aria-hidden /></span><span><strong>No batch</strong>Learns alone, at any time</span></div>}
        </Card>
      </div>

      <ResetPasswordDialog student={student} open={resetting} onClose={() => setResetting(false)} />
      <ModuleAccessDialog
        open={!!moduleRule}
        onOpenChange={(open) => !open && setModuleCourseId(null)}
        courseTitle={courses.find((c) => c.courseId === moduleCourseId)?.course?.title ?? ""}
        target={name}
        modules={moduleRule?.modules ?? []}
        mode={moduleRule?.mode ?? "inherit"}
        selected={moduleRule?.allowed ?? null}
        inheritLabel={moduleRule ? `${moduleSummary(moduleRule.inherited, moduleRule.modules)}, from their batch or course assignment` : ""}
        saving={moduleMutation.isPending}
        onSave={(mode, ids) => moduleCourseId && moduleMutation.mutate({ courseId: moduleCourseId, mode, ids })}
      />
    </Page>
  );
}
