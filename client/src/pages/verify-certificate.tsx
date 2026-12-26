import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { BadgeCheck, CircleX, Loader2, SearchX } from "lucide-react";
import { BrandWordmark } from "@/components/brand/BrandMark";
import { CertPreview, formatDate } from "@/components/certificates/cert-preview";

type VerifyResult = {
  valid: boolean;
  revoked?: boolean;
  code?: string;
  studentName?: string;
  courseTitle?: string;
  issuedAt?: string;
  institute?: string;
  message?: string;
};

/** Public page opened from the certificate's QR code. No sign-in needed. */
export default function VerifyCertificate() {
  const { code = "" } = useParams<{ code: string }>();
  const { data, isLoading, isError } = useQuery<VerifyResult | null>({
    queryKey: ["/api/verify", code],
    queryFn: async () => {
      const res = await fetch(`/api/verify/${encodeURIComponent(code)}`);
      if (res.status === 404) return null;
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "Could not check this certificate.");
      return body;
    },
    retry: false,
  });

  const state = isLoading ? "loading" : isError ? "error" : !data ? "missing" : data.valid ? "valid" : "revoked";

  return (
    <main className="dsh nf vfy">
      <div className="nf-grid" aria-hidden />
      <div className={`nf-glow vfy-glow ${state}`} aria-hidden />
      <div className="vfy-card">
        <div className="vfy-brand">
          <BrandWordmark />
          <span>Certificate check</span>
        </div>

        {state === "loading" ? (
          <div className="vfy-status">
            <Loader2 size={28} className="animate-spin" aria-hidden />
            <b>Checking {code}…</b>
          </div>
        ) : state === "valid" || state === "revoked" ? (
          <>
            <div className={`vfy-status ${state}`}>
              <span className="vfy-ic">
                {state === "valid" ? <BadgeCheck size={26} aria-hidden /> : <CircleX size={26} aria-hidden />}
              </span>
              <div>
                <b>{state === "valid" ? "Verified certificate" : "This certificate was revoked"}</b>
                <small>
                  {state === "valid"
                    ? `Issued by ${data!.institute}. The details below match our records.`
                    : `${data!.institute} has withdrawn it. It is no longer valid.`}
                </small>
              </div>
            </div>
            <CertPreview
              className="vfy-sheet"
              studentName={data!.studentName!}
              courseTitle={data!.courseTitle!}
              issuedAt={data!.issuedAt!}
              code={data!.code!}
              institute={data!.institute}
              revoked={state === "revoked"}
            />
            <dl className="vfy-facts">
              <div>
                <dt>Awarded to</dt>
                <dd>{data!.studentName}</dd>
              </div>
              <div>
                <dt>Course</dt>
                <dd>{data!.courseTitle}</dd>
              </div>
              <div>
                <dt>Issued</dt>
                <dd>{formatDate(data!.issuedAt!)}</dd>
              </div>
              <div>
                <dt>Certificate ID</dt>
                <dd className="mono">{data!.code}</dd>
              </div>
            </dl>
          </>
        ) : (
          <div className={`vfy-status ${state === "missing" ? "missing" : "revoked"}`}>
            <span className="vfy-ic">
              <SearchX size={26} aria-hidden />
            </span>
            <div>
              <b>{state === "missing" ? "No certificate found" : "Couldn't check right now"}</b>
              <small>
                {state === "missing"
                  ? `Nothing was issued with the ID “${code}”. Check it was typed exactly as printed.`
                  : "Please try again in a minute."}
              </small>
            </div>
          </div>
        )}

        <p className="vfy-foot">
          Certificates are checked live against the institute's records. <Link href="/auth">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
