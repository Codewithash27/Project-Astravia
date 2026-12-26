import { BRAND } from "@shared/brand";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** A small on-screen copy of the PDF certificate (same layout, scaled down). */
export function CertPreview({
  studentName,
  courseTitle,
  issuedAt,
  code,
  institute,
  revoked,
  className,
}: {
  studentName: string;
  courseTitle: string;
  issuedAt: string | Date;
  code: string;
  institute?: string;
  revoked?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("crt-sheet", revoked && "revoked", className)} aria-label={`Certificate for ${courseTitle}`}>
      <div className="crt-sheet-top">
        <span>
          <i aria-hidden /> {institute || BRAND}
        </span>
        <span>ID {code}</span>
      </div>
      <span className="crt-seal" aria-hidden>
        <Check size={14} strokeWidth={3.4} />
      </span>
      <span className="crt-kicker">Certificate of completion</span>
      <b className="crt-name">{studentName}</b>
      <span className="crt-rule" aria-hidden />
      <span className="crt-course">{courseTitle}</span>
      <span className="crt-date">{formatDate(issuedAt)}</span>
      {revoked ? <span className="crt-void">Revoked</span> : null}
    </div>
  );
}

export function formatDate(value: string | Date) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
