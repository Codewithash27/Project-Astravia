import { useMemo, useState } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award, Ban, Download, ExternalLink, Eye, Plus, RotateCcw, Search, Sparkles, TriangleAlert,
} from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { FactLine } from "@/components/dashboard/fact-line";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { CertPreview, formatDate } from "@/components/certificates/cert-preview";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

type Issued = {
  id: number;
  code: string;
  userId: number;
  courseId: number;
  studentName: string;
  username: string | null;
  courseTitle: string;
  issuedAt: string;
  issuedBy: number | null;
  revokedAt: string | null;
};
type Ready = { userId: number; studentName: string; username: string; courseId: number; courseTitle: string; completedAt: string };
type Open = { userId: number; studentName: string; username: string; courseId: number; courseTitle: string; progress: number };
type AdminData = { institute?: string; issued: Issued[]; ready: Ready[]; enrollments: Open[] };

const KEY = ["/api/admin/certificates"];
const DIALOG =
  "max-w-md gap-0 overflow-hidden rounded-[28px] border border-white/[0.09] bg-[#0f0f18] p-0 font-[Manrope,system-ui,sans-serif] text-[#F3F2FA] shadow-[0_28px_80px_rgba(0,0,0,0.55)] [&>button.absolute]:hidden";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase();
}

export default function AdminCertificates() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "revoked">("all");
  const [issueOpen, setIssueOpen] = useState(false);
  const [pickStudent, setPickStudent] = useState("");
  const [pickCourse, setPickCourse] = useState("");
  const [toRevoke, setToRevoke] = useState<Issued | null>(null);
  const [viewing, setViewing] = useState<Issued | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery<AdminData>({ queryKey: KEY });
  const issued = data?.issued ?? [];
  const ready = data?.ready ?? [];
  const open = data?.enrollments ?? [];

  const stats = useMemo(() => {
    const active = issued.filter((c) => !c.revokedAt);
    return {
      active: active.length,
      revoked: issued.length - active.length,
      students: new Set(active.map((c) => c.userId)).size,
    };
  }, [issued]);

  const visible = issued.filter((c) => {
    if (filter === "active" && c.revokedAt) return false;
    if (filter === "revoked" && !c.revokedAt) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [c.studentName, c.username ?? "", c.courseTitle, c.code].some((v) => v.toLowerCase().includes(q));
  });

  // Manual issue: any enrolled student without an active certificate (completed or not).
  const candidates = useMemo(() => {
    const revoked = issued.filter((c) => c.revokedAt);
    const rows = [
      ...ready.map((r) => ({ ...r, progress: 100 })),
      ...open,
      ...revoked.map((c) => ({
        userId: c.userId,
        studentName: c.studentName,
        username: c.username ?? "",
        courseId: c.courseId,
        courseTitle: c.courseTitle,
        progress: -1,
      })),
    ];
    const students = new Map<number, { name: string; username: string }>();
    rows.forEach((r) => students.set(r.userId, { name: r.studentName, username: r.username }));
    return { rows, students: Array.from(students.entries()).sort((a, b) => a[1].name.localeCompare(b[1].name)) };
  }, [ready, open, issued]);
  const studentCourses = candidates.rows.filter((r) => String(r.userId) === pickStudent);
  const picked = studentCourses.find((r) => String(r.courseId) === pickCourse);

  const issueMutation = useMutation({
    mutationFn: async (v: { userId: number; courseId: number }) => {
      setBusyKey(`${v.userId}:${v.courseId}`);
      const res = await apiRequest("POST", "/api/admin/certificates", v);
      return res.json();
    },
    onSuccess: (body) => {
      toast({
        title: body.reissued ? "Certificate restored" : "Certificate issued",
        description: `${body.certificate.studentName} · ${body.certificate.courseTitle}`,
      });
      queryClient.invalidateQueries({ queryKey: KEY });
      setIssueOpen(false);
      setPickStudent("");
      setPickCourse("");
    },
    onError: (error: Error) =>
      toast({ title: "Couldn't issue it", description: error.message.replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
    onSettled: () => setBusyKey(null),
  });

  const issueAll = async () => {
    for (const r of ready) {
      // one by one so a single failure doesn't hide the rest
      await issueMutation.mutateAsync({ userId: r.userId, courseId: r.courseId }).catch(() => undefined);
    }
  };

  const revokeMutation = useMutation({
    mutationFn: async (c: Issued) => {
      await apiRequest("POST", `/api/admin/certificates/${c.id}/revoke`);
      return c;
    },
    onSuccess: (c) => {
      toast({ title: "Certificate revoked", description: `${c.code} now shows as not valid when checked.` });
      queryClient.invalidateQueries({ queryKey: KEY });
      setToRevoke(null);
    },
    onError: (error: Error) =>
      toast({ title: "Couldn't revoke it", description: error.message.replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });

  return (
    <DashboardLayout>
      <div className="dsh res crt">
        <header className="res-head">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">Academics / Certificates</span>
            </div>
            <h1 className="res-title">
              Course certificates
            </h1>
          </div>
          <HeaderIconButton
            label="Issue certificate"
            icon={<Plus strokeWidth={2.4} aria-hidden />}
            onClick={() => setIssueOpen(true)}
            disabled={isLoading}
          />
        </header>

        <FactLine
          items={[
            [isLoading ? "—" : stats.active, "valid"],
            [isLoading ? "—" : ready.length, "ready to issue"],
            [isLoading ? "—" : stats.revoked, "revoked"],
            [isLoading ? "—" : stats.students, stats.students === 1 ? "student has one" : "students have one"],
          ]}
        />

        {isError ? (
          <div className="cmt-alert">
            <p>Couldn't load certificates. Refresh the page to try again.</p>
          </div>
        ) : null}

        {ready.length ? (
          <section className="dsh-card crt-ready">
            <div className="cmt-card-head">
              <div>
                <span className="k">Finished the course</span>
                <h2>
                  Ready to certify
                </h2>
              </div>
              <button
                type="button"
                className="dsh-btn lime"
                onClick={issueAll}
                disabled={issueMutation.isPending}
              >
                <Sparkles size={15} aria-hidden /> Issue all {ready.length}
              </button>
            </div>
            <p className="cmt-muted crt-ready-note">
              Students also get these automatically the next time they open their Certificates page.
            </p>
            <ul className="rpt-list crt-rows">
              {ready.map((r) => {
                const k = `${r.userId}:${r.courseId}`;
                return (
                  <li key={k}>
                    <span className="crt-avatar">{initials(r.studentName)}</span>
                    <div className="crt-row-copy">
                      <b>{r.studentName}</b>
                      <small>
                        {r.courseTitle} · finished {formatDate(r.completedAt)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="tex-btn ghost crt-row-btn"
                      onClick={() => issueMutation.mutate({ userId: r.userId, courseId: r.courseId })}
                      disabled={issueMutation.isPending}
                    >
                      {busyKey === k ? "Issuing..." : "Issue"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section className="dsh-card crt-issued">
          <div className="cmt-card-head">
            <h2>
              All certificates
            </h2>
            <div className="crt-tools">
              <div className="crt-tabs" role="tablist" aria-label="Filter">
                {(["all", "active", "revoked"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="tab"
                    aria-selected={filter === f}
                    className={cn(filter === f && "on")}
                    onClick={() => setFilter(f)}
                  >
                    {f === "all" ? "All" : f === "active" ? "Valid" : "Revoked"}
                  </button>
                ))}
              </div>
              <label className="res-search crt-search">
                <Search strokeWidth={2} aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, course or ID..."
                  aria-label="Search certificates"
                />
              </label>
            </div>
          </div>

          {isLoading ? (
            <div className="cmt-skel" />
          ) : visible.length ? (
            <ul className="rpt-list crt-rows">
              {visible.map((c) => (
                <li key={c.id} className={cn(c.revokedAt && "is-revoked")}>
                  <span className="crt-avatar">{initials(c.studentName)}</span>
                  <div className="crt-row-copy">
                    <b>
                      {c.studentName}
                      {c.username ? <em>@{c.username}</em> : null}
                    </b>
                    <small>
                      {c.courseTitle} · {formatDate(c.issuedAt)}
                    </small>
                  </div>
                  <code className="crt-code">{c.code}</code>
                  {c.revokedAt ? (
                    <span className="res-chip rose">Revoked</span>
                  ) : (
                    <span className={cn("res-chip", c.issuedBy ? "violet" : "lime")}>
                      {c.issuedBy ? "By admin" : "Earned"}
                    </span>
                  )}
                  <div className="crt-row-actions">
                    <button
                      type="button"
                      className="crt-icon"
                      onClick={() => setViewing(c)}
                      aria-label={`Preview ${c.code}`}
                      title="Preview certificate"
                    >
                      <Eye size={16} aria-hidden />
                    </button>
                    {c.revokedAt ? (
                      <button
                        type="button"
                        className="crt-icon"
                        onClick={() => issueMutation.mutate({ userId: c.userId, courseId: c.courseId })}
                        aria-label={`Restore ${c.code}`}
                        title="Restore certificate"
                        disabled={issueMutation.isPending}
                      >
                        <RotateCcw size={16} aria-hidden />
                      </button>
                    ) : (
                      <>
                        <a
                          className="crt-icon"
                          href={`/api/certificates/${c.code}/pdf`}
                          download
                          aria-label={`Download ${c.code}`}
                          title="Download PDF"
                        >
                          <Download size={16} aria-hidden />
                        </a>
                        <a
                          className="crt-icon"
                          href={`/verify/${c.code}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open verification page for ${c.code}`}
                          title="Open verification page"
                        >
                          <ExternalLink size={16} aria-hidden />
                        </a>
                        <button
                          type="button"
                          className="crt-icon danger"
                          onClick={() => setToRevoke(c)}
                          aria-label={`Revoke ${c.code}`}
                          title="Revoke"
                        >
                          <Ban size={16} aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="cmt-empty">
              <Award size={22} aria-hidden />
              <b>{issued.length ? "Nothing matches" : "No certificates yet"}</b>
              <p>
                {issued.length
                  ? "Try another name, course or ID."
                  : "Certificates appear here when students finish a course, or when you issue one."}
              </p>
            </div>
          )}
        </section>

        {/* Quick preview */}
        <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
          <DialogContent className={cn(DIALOG, "max-w-[640px]")}>
            {viewing ? (
              <div className="crt-view">
                <DialogHeader className="space-y-1 text-left">
                  <DialogTitle className="font-[Fraunces,Georgia,serif] text-[24px] font-medium tracking-[-0.03em]">
                    {viewing.studentName}
                  </DialogTitle>
                  <DialogDescription className="text-sm text-[#A3A1B8]">
                    {viewing.courseTitle} · issued {formatDate(viewing.issuedAt)}
                    {viewing.revokedAt ? " · revoked" : ""}
                  </DialogDescription>
                </DialogHeader>
                <CertPreview
                  studentName={viewing.studentName}
                  courseTitle={viewing.courseTitle}
                  issuedAt={viewing.issuedAt}
                  code={viewing.code}
                  institute={data?.institute}
                  revoked={!!viewing.revokedAt}
                  className="crt-view-sheet"
                />
                <div className="crt-view-actions">
                  <button type="button" className="tex-btn ghost" onClick={() => setViewing(null)}>
                    Close
                  </button>
                  {viewing.revokedAt ? null : (
                    <a className="tex-btn lime" href={`/api/certificates/${viewing.code}/pdf`} download>
                      <Download size={16} aria-hidden /> Download PDF
                    </a>
                  )}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>

        {/* Issue by hand */}
        <Dialog open={issueOpen} onOpenChange={(o) => !issueMutation.isPending && setIssueOpen(o)}>
          <DialogContent className={DIALOG}>
            <div className="px-6 pb-2 pt-6">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D4FF3F]/15 text-[#D4FF3F]">
                <Award className="h-6 w-6" aria-hidden />
              </div>
              <DialogHeader className="space-y-2 text-center">
                <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                  Issue a certificate
                </DialogTitle>
                <DialogDescription className="text-center text-sm text-[#A3A1B8]">
                  For a student enrolled in the course.
                </DialogDescription>
              </DialogHeader>
              <div className="crt-form">
                <label>
                  <span>Student</span>
                  <select
                    value={pickStudent}
                    onChange={(e) => {
                      setPickStudent(e.target.value);
                      setPickCourse("");
                    }}
                  >
                    <option value="">Choose a student</option>
                    {candidates.students.map(([id, s]) => (
                      <option key={id} value={id}>
                        {s.name} (@{s.username})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Course</span>
                  <select value={pickCourse} onChange={(e) => setPickCourse(e.target.value)} disabled={!pickStudent}>
                    <option value="">{pickStudent ? "Choose a course" : "Pick a student first"}</option>
                    {studentCourses.map((r) => (
                      <option key={r.courseId} value={r.courseId}>
                        {r.courseTitle}{" "}
                        {r.progress === 100 ? "· finished" : r.progress < 0 ? "· revoked" : `· ${r.progress}% done`}
                      </option>
                    ))}
                  </select>
                </label>
                {picked && picked.progress >= 0 && picked.progress < 100 ? (
                  <div className="flex gap-2 rounded-2xl border border-[#FFB547]/30 bg-[#FFB547]/10 p-3 text-sm text-[#FFB547]">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <p>This student is only {picked.progress}% through the course. Issue early only if you're sure.</p>
                  </div>
                ) : null}
                {!candidates.students.length ? (
                  <p className="cmt-muted">Every enrolled student already has a certificate.</p>
                ) : null}
              </div>
            </div>
            <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
              <button
                type="button"
                className="tex-btn ghost flex-1"
                onClick={() => setIssueOpen(false)}
                disabled={issueMutation.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tex-btn lime flex-1"
                onClick={() => picked && issueMutation.mutate({ userId: picked.userId, courseId: picked.courseId })}
                disabled={!picked || issueMutation.isPending}
              >
                {issueMutation.isPending ? "Issuing..." : "Issue certificate"}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Revoke */}
        <Dialog open={!!toRevoke} onOpenChange={(o) => !o && !revokeMutation.isPending && setToRevoke(null)}>
          <DialogContent className={DIALOG}>
            <div className="px-6 pb-2 pt-6">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF8FA6]/15 text-[#FF8FA6]">
                <Ban className="h-6 w-6" aria-hidden />
              </div>
              <DialogHeader className="space-y-2 text-center">
                <DialogTitle className="text-center font-[Fraunces,Georgia,serif] text-[28px] font-medium tracking-[-0.03em]">
                  Revoke certificate
                </DialogTitle>
                <DialogDescription className="break-words text-center text-sm text-[#A3A1B8]">
                  {toRevoke && `${toRevoke.studentName} · ${toRevoke.courseTitle} · ${toRevoke.code}`}
                </DialogDescription>
              </DialogHeader>
              <div className="mt-4 flex gap-2 rounded-2xl border border-[#FFB547]/30 bg-[#FFB547]/10 p-3 text-sm text-[#FFB547]">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>Anyone who scans its QR code will see it's no longer valid. You can restore it later.</p>
              </div>
            </div>
            <DialogFooter className="gap-2 px-6 pb-6 pt-4 sm:gap-2">
              <button
                type="button"
                className="tex-btn ghost flex-1"
                onClick={() => setToRevoke(null)}
                disabled={revokeMutation.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tex-btn rose flex-1"
                onClick={() => toRevoke && revokeMutation.mutate(toRevoke)}
                disabled={revokeMutation.isPending}
              >
                {revokeMutation.isPending ? "Revoking..." : "Revoke"}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
