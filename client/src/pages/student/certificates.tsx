import { BRAND } from "@shared/brand";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Award, Copy, Download, ExternalLink, GraduationCap, Linkedin, Lock } from "lucide-react";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { FactLine } from "@/components/dashboard/fact-line";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { CertPreview, formatDate } from "@/components/certificates/cert-preview";
import { UpgradeHint } from "@/components/shop/upgrade-hint";
import { useToast } from "@/hooks/use-toast";

type MyCert = {
  id: number;
  code: string;
  courseId: number;
  studentName: string;
  courseTitle: string;
  issuedAt: string;
  verifyUrl: string;
};
type InProgress = { courseId: number; title: string; progress: number };

export default function StudentCertificates() {
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<{ institute: string; certificates: MyCert[]; inProgress: InProgress[]; notIncluded?: { courseId: number; title: string }[] }>({
    queryKey: ["/api/certificates/mine"],
  });
  const certs = data?.certificates ?? [];
  const pending = data?.inProgress ?? [];
  const without = data?.notIncluded ?? [];
  const closest = pending[0];
  const institute = data?.institute || BRAND;

  const copyLink = async (cert: MyCert) => {
    try {
      await navigator.clipboard.writeText(cert.verifyUrl);
      toast({ title: "Link copied", description: "Anyone with this link can check your certificate is real." });
    } catch {
      toast({ title: "Couldn't copy", description: cert.verifyUrl, variant: "destructive" });
    }
  };

  const linkedInUrl = (cert: MyCert) => {
    const d = new Date(cert.issuedAt);
    const q = new URLSearchParams({
      startTask: "CERTIFICATION_NAME",
      name: cert.courseTitle,
      organizationName: institute,
      issueYear: String(d.getFullYear()),
      issueMonth: String(d.getMonth() + 1),
      certUrl: cert.verifyUrl,
      certId: cert.code,
    });
    return `https://www.linkedin.com/profile/add?${q}`;
  };

  return (
    <DashboardLayout>
      <div className="dsh res crt">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">Learning / Certificates</span>
            </div>
            <h1 className="res-title">
              My certificates
            </h1>
          </div>
          <FactLine
            items={[
              [isLoading ? "—" : certs.length, "earned"],
              [isLoading ? "—" : pending.length, "in progress"],
              closest ? [`${closest.progress}%`, `done in ${closest.title}, your closest`] : null,
            ]}
          />
        </header>

        {isError ? (
          <div className="cmt-alert">
            <p>Couldn't load your certificates. Refresh the page to try again.</p>
          </div>
        ) : null}

        <section className="crt-section">
          <div className="cmt-list-head">
            <span className="k">Earned</span>
          </div>
          {isLoading ? (
            <div className="crt-grid">
              <div className="cmt-skel crt-skel" />
              <div className="cmt-skel crt-skel" />
            </div>
          ) : certs.length ? (
            <div className="crt-grid">
              {certs.map((cert) => (
                <article key={cert.id} className="dsh-card crt-card">
                  <CertPreview
                    studentName={cert.studentName}
                    courseTitle={cert.courseTitle}
                    issuedAt={cert.issuedAt}
                    code={cert.code}
                    institute={institute}
                  />
                  <div className="crt-card-foot">
                    <div className="crt-card-copy">
                      <b>{cert.courseTitle}</b>
                      <small>
                        Issued {formatDate(cert.issuedAt)} · {cert.code}
                      </small>
                    </div>
                    <div className="crt-actions">
                      <a className="dsh-btn lime" href={`/api/certificates/${cert.code}/pdf`} download>
                        <Download size={15} strokeWidth={2.4} aria-hidden /> PDF
                      </a>
                      <button
                        type="button"
                        className="crt-icon"
                        onClick={() => copyLink(cert)}
                        aria-label="Copy verification link"
                        title="Copy verification link"
                      >
                        <Copy size={16} aria-hidden />
                      </button>
                      <a
                        className="crt-icon"
                        href={linkedInUrl(cert)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Add to LinkedIn"
                        title="Add to LinkedIn"
                      >
                        <Linkedin size={16} aria-hidden />
                      </a>
                      <a
                        className="crt-icon"
                        href={`/verify/${cert.code}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open verification page"
                        title="Open verification page"
                      >
                        <ExternalLink size={16} aria-hidden />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="dsh-card cmt-empty crt-empty">
              <Award size={24} aria-hidden />
              <b>No certificates yet</b>
              <p>
                {without.length && !pending.length ? (
                  <>
                    Certificates aren't in your plan. <UpgradeHint feature="certificate" />
                  </>
                ) : (
                  "Finish every lesson in a course and its certificate appears here, ready to download and share."
                )}
              </p>
            </div>
          )}
        </section>

        {pending.length ? (
          <section className="crt-section">
            <div className="cmt-list-head">
              <span className="k">On the way</span>
              <span className="cmt-muted">Complete the course to unlock</span>
            </div>
            <ul className="rpt-list crt-progress">
              {pending.map((c) => (
                <li key={c.courseId}>
                  <span className="cmt-file-ic violet">
                    <GraduationCap size={18} aria-hidden />
                  </span>
                  <div className="crt-progress-copy">
                    <b>{c.title}</b>
                    <div className="crt-bar" role="progressbar" aria-valuenow={c.progress} aria-valuemin={0} aria-valuemax={100}>
                      <i style={{ width: `${Math.max(2, c.progress)}%` }} />
                    </div>
                  </div>
                  <span className="crt-pct">{c.progress}%</span>
                  <Link href={`/student/my-courses/${c.courseId}`} className="tex-btn ghost crt-continue">
                    Continue
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {without.length && (certs.length || pending.length) ? (
          <p className="plan-note">
            <Lock size={14} aria-hidden />
            Certificates aren't in your plan for {without.map((c) => c.title).join(", ")}.
          </p>
        ) : null}
      </div>
    </DashboardLayout>
  );
}
