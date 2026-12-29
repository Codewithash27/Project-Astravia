/**
 * Course completion certificates.
 *
 * A student earns a certificate when their enrollment reaches 100% (enrollments.completed_at
 * is set) and their plan includes certificates (see feature-access.ts). It is issued the first
 * time they open their Certificates page. Admins can also
 * issue one by hand to any enrolled student of their own tenant, and revoke it again.
 *
 * Every certificate has a random public code. The PDF carries a QR code that opens
 * /verify/<code>, a public page that says whether the certificate is real and still valid.
 *
 * Routes
 *   GET  /api/certificates/mine                      (logged in: own certificates, auto-issues earned ones)
 *   GET  /api/certificates/:code/pdf[?inline=1]      (owner, or admin of the same tenant)
 *   GET  /api/verify/:code                           (public)
 *   GET  /api/admin/certificates                     (admin)
 *   POST /api/admin/certificates  { userId, courseId } (admin: issue or re-issue)
 *   POST /api/admin/certificates/:id/revoke          (admin)
 */
import { BRAND } from "@shared/brand";
import type { Express, Request, Response, NextFunction } from "express";
import { randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { db } from "./db";
import { featureGate } from "./feature-access";
import { certificates, courses, enrollments, tenants, users, type Certificate, type User } from "@shared/schema";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const VERIFY_WINDOW_MS = 60_000;
const VERIFY_MAX = 60;
const verifyHits = new Map<string, { count: number; start: number }>();

function newCode() {
  const bytes = randomBytes(8);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `AS-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function fullName(u: Pick<User, "firstName" | "lastName" | "username">) {
  return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.username;
}

function isAdminUser(u: any) {
  return u?.role === "admin" || u?.role === "superadmin";
}

function verifyUrl(req: Request, code: string) {
  const base = (process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  return `${base}/verify/${code}`;
}

function publicCert(c: Certificate, req: Request) {
  return {
    id: c.id,
    code: c.code,
    courseId: c.courseId,
    userId: c.userId,
    studentName: c.studentName,
    courseTitle: c.courseTitle,
    issuedAt: c.issuedAt,
    issuedBy: c.issuedBy,
    revokedAt: c.revokedAt,
    verifyUrl: verifyUrl(req, c.code),
  };
}

/** Insert a certificate with a fresh code; retries on the (very unlikely) code clash. */
async function insertCertificate(values: Omit<typeof certificates.$inferInsert, "code">) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const [row] = await db.insert(certificates).values({ ...values, code: newCode() }).returning();
      return row;
    } catch (error: any) {
      if (error?.code === "23505" && String(error?.constraint || "").includes("code")) continue;
      throw error;
    }
  }
  throw new Error("Could not create a unique certificate code.");
}

// ---------------------------------------------------------------- PDF

const C = {
  bg: rgb(0.055, 0.063, 0.071),
  panel: rgb(0.078, 0.09, 0.102),
  mint: rgb(0.31, 0.878, 0.627),
  emerald: rgb(0.086, 0.525, 0.353),
  text: rgb(0.949, 0.961, 0.965),
  muted: rgb(0.63, 0.663, 0.694),
};

/** The standard PDF fonts only cover Latin-1: swap anything else so drawing never throws. */
function safe(text: string) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function fitSize(font: PDFFont, text: string, max: number, width: number, min = 12) {
  let size = max;
  while (size > min && font.widthOfTextAtSize(text, size) > width) size -= 1;
  return size;
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = C.text, spacing = 0) {
  const t = safe(text);
  const w = font.widthOfTextAtSize(t, size) + spacing * Math.max(0, t.length - 1);
  if (!spacing) {
    page.drawText(t, { x: (page.getWidth() - w) / 2, y, size, font, color });
    return;
  }
  let x = (page.getWidth() - w) / 2;
  for (const ch of t) {
    page.drawText(ch, { x, y, size, font, color });
    x += font.widthOfTextAtSize(ch, size) + spacing;
  }
}

function spaced(page: PDFPage, text: string, x: number, y: number, font: PDFFont, size: number, color: any, spacing: number) {
  for (const ch of safe(text)) {
    page.drawText(ch, { x, y, size, font, color });
    x += font.widthOfTextAtSize(ch, size) + spacing;
  }
}

function spacedWidth(text: string, font: PDFFont, size: number, spacing: number) {
  const t = safe(text);
  return font.widthOfTextAtSize(t, size) + spacing * Math.max(0, t.length - 1);
}

async function buildPdf(cert: Certificate, institute: string, url: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Certificate - ${safe(cert.courseTitle)}`);
  pdf.setAuthor(safe(institute));
  pdf.setSubject(`Certificate of completion ${cert.code}`);
  pdf.setCreator(`${BRAND} by Codewithash27`);

  const page = pdf.addPage([842, 595]); // A4 landscape
  const W = page.getWidth();
  const H = page.getHeight();
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBoldItalic);
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  // Background, soft glows, double frame
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: C.bg });
  // Stacked faint circles fake a soft radial glow (PDF has no blur).
  for (let i = 0; i < 14; i++) {
    page.drawCircle({ x: W - 70, y: H - 50, size: 300 - i * 20, color: C.mint, opacity: 0.009 });
    page.drawCircle({ x: 60, y: 40, size: 280 - i * 19, color: C.emerald, opacity: 0.016 });
  }
  page.drawRectangle({ x: 22, y: 22, width: W - 44, height: H - 44, borderColor: C.mint, borderWidth: 1.2, borderOpacity: 0.55 });
  page.drawRectangle({ x: 30, y: 30, width: W - 60, height: H - 60, borderColor: C.text, borderWidth: 0.5, borderOpacity: 0.12 });

  // Top bar: institute (left), certificate id (right)
  page.drawRectangle({ x: 60, y: H - 78, width: 10, height: 10, color: C.mint });
  spaced(page, institute.toUpperCase(), 78, H - 77, bold, 10, C.text, 1.6);
  const idText = `ID  ${cert.code}`;
  spaced(page, idText, W - 60 - spacedWidth(idText, bold, 9, 1.2), H - 76, bold, 9, C.muted, 1.2);

  // Badge
  const bx = W / 2;
  const by = H - 132;
  page.drawCircle({ x: bx, y: by, size: 26, color: C.mint, opacity: 0.12 });
  page.drawCircle({ x: bx, y: by, size: 19, color: C.mint });
  page.drawSvgPath("M -8 0 L -2.5 6 L 8.5 -6", { x: bx, y: by, borderColor: C.bg, borderWidth: 3.2 });

  centered(page, "CERTIFICATE OF COMPLETION", H - 196, bold, 13, C.mint, 4);
  centered(page, "This is to certify that", H - 236, serifItalic, 16, C.muted);

  const name = safe(cert.studentName);
  const nameSize = fitSize(serif, name, 50, W - 200, 24);
  centered(page, name, H - 300, serif, nameSize, C.text);
  page.drawRectangle({ x: W / 2 - 150, y: H - 318, width: 300, height: 1.4, color: C.mint });

  centered(page, "has successfully completed the course", H - 352, serifItalic, 16, C.muted);
  const title = safe(cert.courseTitle);
  centered(page, title, H - 392, bold, fitSize(bold, title, 24, W - 220, 12), C.text);

  // Footer: date | signatory | QR
  const issued = new Date(cert.issuedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  spaced(page, "DATE OF ISSUE", 70, 122, bold, 8, C.muted, 1.4);
  page.drawText(safe(issued), { x: 70, y: 100, size: 15, font: serif, color: C.text });
  page.drawRectangle({ x: 70, y: 90, width: 170, height: 0.6, color: C.text, opacity: 0.25 });

  page.drawRectangle({ x: W / 2 - 100, y: 112, width: 200, height: 0.8, color: C.mint, opacity: 0.7 });
  page.drawText(safe(institute), {
    x: W / 2 - serif.widthOfTextAtSize(safe(institute), 13) / 2,
    y: 92,
    size: 13,
    font: serif,
    color: C.text,
  });
  centered(page, "AUTHORISED BY", 76, bold, 8, C.muted, 1.4);

  const qr = await QRCode.toBuffer(url, {
    type: "png",
    margin: 1,
    width: 240,
    errorCorrectionLevel: "M",
    color: { dark: "#0B0F0E", light: "#4FE0A0" },
  });
  const qrImage = await pdf.embedPng(qr);
  const qs = 76;
  page.drawImage(qrImage, { x: W - 66 - qs, y: 62, width: qs, height: qs });
  const scan = "SCAN TO VERIFY";
  spaced(page, scan, W - 78 - qs - spacedWidth(scan, bold, 8, 1.4), 112, bold, 8, C.mint, 1.4);
  const shortUrl = safe(url.replace(/^https?:\/\//, ""));
  const urlSize = fitSize(sans, shortUrl, 8, 190, 5);
  page.drawText(shortUrl, { x: W - 78 - qs - sans.widthOfTextAtSize(shortUrl, urlSize), y: 98, size: urlSize, font: sans, color: C.muted });

  return pdf.save();
}

// ---------------------------------------------------------------- routes

function requireLogin(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ message: "Please sign in." });
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated() && isAdminUser(req.user)) return next();
  res.status(403).json({ message: "Only admins can manage certificates." });
}

function fail(res: Response, error: unknown, what: string) {
  console.error(`[certificates] ${what}:`, error);
  res.status(500).json({ message: `Could not ${what}. Please try again.` });
}

export function registerCertificateRoutes(app: Express) {
  // Own certificates. Earned (100% complete) courses are issued here on first visit.
  app.get("/api/certificates/mine", requireLogin, async (req, res) => {
    try {
      const me = req.user as User;
      const rows = await db
        .select({ e: enrollments, course: courses })
        .from(enrollments)
        .innerJoin(courses, eq(courses.id, enrollments.courseId))
        .where(and(eq(enrollments.userId, me.id), eq(courses.tenantId, me.tenantId)));

      let mine = await db.select().from(certificates).where(eq(certificates.userId, me.id));
      const have = new Set(mine.map((c) => c.courseId));
      const included = await featureGate(me, "certificate");
      const earned = rows.filter((r) => r.e.completedAt && !have.has(r.course.id) && included(r.course.id));
      for (const r of earned) {
        try {
          await insertCertificate({
            userId: me.id,
            courseId: r.course.id,
            tenantId: me.tenantId,
            studentName: fullName(me),
            courseTitle: r.course.title,
            issuedAt: r.e.completedAt ?? new Date(),
            issuedBy: null,
          });
        } catch (error: any) {
          if (error?.code !== "23505") throw error; // issued by a parallel request: fine
        }
      }
      if (earned.length) mine = await db.select().from(certificates).where(eq(certificates.userId, me.id));

      const certified = new Set(mine.map((c) => c.courseId));
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, me.tenantId));
      res.json({
        institute: tenant?.name || BRAND,
        certificates: mine
          .filter((c) => !c.revokedAt)
          .sort((a, b) => +new Date(b.issuedAt) - +new Date(a.issuedAt))
          .map((c) => publicCert(c, req)),
        inProgress: rows
          .filter((r) => !certified.has(r.course.id) && !r.e.completedAt && included(r.course.id))
          .map((r) => ({ courseId: r.course.id, title: r.course.title, progress: r.e.progress }))
          .sort((a, b) => b.progress - a.progress),
        notIncluded: rows
          .filter((r) => !certified.has(r.course.id) && !included(r.course.id))
          .filter((r) => !r.e.accessExpiresAt || new Date(r.e.accessExpiresAt) > new Date())
          .map((r) => ({ courseId: r.course.id, title: r.course.title })),
      });
    } catch (error) {
      fail(res, error, "load your certificates");
    }
  });

  app.get("/api/certificates/:code/pdf", requireLogin, async (req, res) => {
    try {
      const me = req.user as User;
      const [cert] = await db.select().from(certificates).where(eq(certificates.code, String(req.params.code).toUpperCase()));
      const allowed = cert && (cert.userId === me.id || (isAdminUser(me) && cert.tenantId === me.tenantId));
      if (!cert || !allowed) return res.status(404).json({ message: "Certificate not found." });
      if (cert.revokedAt) return res.status(410).json({ message: "This certificate has been revoked." });

      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, cert.tenantId));
      const bytes = await buildPdf(cert, tenant?.name || BRAND, verifyUrl(req, cert.code));
      const fileName = `Certificate-${cert.courseTitle.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "")}-${cert.code}.pdf`;
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `${req.query.inline ? "inline" : "attachment"}; filename="${fileName}"`);
      res.setHeader("Cache-Control", "private, no-store");
      res.send(Buffer.from(bytes));
    } catch (error) {
      fail(res, error, "create the PDF");
    }
  });

  // Public: anyone with the code (QR) can check a certificate. Shows only what is printed on it.
  app.get("/api/verify/:code", async (req, res) => {
    const ip = req.ip || "unknown";
    const now = Date.now();
    const hit = verifyHits.get(ip);
    if (!hit || now - hit.start > VERIFY_WINDOW_MS) verifyHits.set(ip, { count: 1, start: now });
    else if (++hit.count > VERIFY_MAX) return res.status(429).json({ message: "Too many checks. Try again in a minute." });

    try {
      const code = String(req.params.code || "").toUpperCase().slice(0, 32);
      const [cert] = await db.select().from(certificates).where(eq(certificates.code, code));
      if (!cert) return res.status(404).json({ valid: false, message: "No certificate has this ID." });
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, cert.tenantId));
      res.json({
        valid: !cert.revokedAt,
        revoked: !!cert.revokedAt,
        code: cert.code,
        studentName: cert.studentName,
        courseTitle: cert.courseTitle,
        issuedAt: cert.issuedAt,
        institute: tenant?.name || BRAND,
      });
    } catch (error) {
      fail(res, error, "check this certificate");
    }
  });

  app.get("/api/admin/certificates", requireAdmin, async (req, res) => {
    try {
      const me = req.user as User;
      const issued = await db.select().from(certificates).where(eq(certificates.tenantId, me.tenantId));
      const rows = await db
        .select({ e: enrollments, course: courses, student: users })
        .from(enrollments)
        .innerJoin(courses, eq(courses.id, enrollments.courseId))
        .innerJoin(users, eq(users.id, enrollments.userId))
        .where(and(eq(courses.tenantId, me.tenantId), eq(users.role, "student")));

      const key = (u: number, c: number) => `${u}:${c}`;
      const hasCert = new Set(issued.map((c) => key(c.userId, c.courseId)));
      const usernames = new Map(rows.map((r) => [r.student.id, r.student.username]));
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, me.tenantId));

      res.json({
        institute: tenant?.name || BRAND,
        issued: issued
          .sort((a, b) => +new Date(b.issuedAt) - +new Date(a.issuedAt))
          .map((c) => ({ ...publicCert(c, req), username: usernames.get(c.userId) ?? null })),
        ready: rows
          .filter((r) => r.e.completedAt && !hasCert.has(key(r.student.id, r.course.id)))
          .map((r) => ({
            userId: r.student.id,
            studentName: fullName(r.student),
            username: r.student.username,
            courseId: r.course.id,
            courseTitle: r.course.title,
            completedAt: r.e.completedAt,
          })),
        enrollments: rows
          .filter((r) => !hasCert.has(key(r.student.id, r.course.id)) && !r.e.completedAt)
          .map((r) => ({
            userId: r.student.id,
            studentName: fullName(r.student),
            username: r.student.username,
            courseId: r.course.id,
            courseTitle: r.course.title,
            progress: r.e.progress,
          })),
      });
    } catch (error) {
      fail(res, error, "load certificates");
    }
  });

  app.post("/api/admin/certificates", requireAdmin, async (req, res) => {
    try {
      const me = req.user as User;
      const userId = Number(req.body?.userId);
      const courseId = Number(req.body?.courseId);
      if (!Number.isInteger(userId) || !Number.isInteger(courseId)) {
        return res.status(400).json({ message: "Pick a student and a course." });
      }
      const [row] = await db
        .select({ e: enrollments, course: courses, student: users })
        .from(enrollments)
        .innerJoin(courses, eq(courses.id, enrollments.courseId))
        .innerJoin(users, eq(users.id, enrollments.userId))
        .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId), eq(courses.tenantId, me.tenantId)));
      if (!row || row.student.tenantId !== me.tenantId) {
        return res.status(404).json({ message: "That student isn't enrolled in this course." });
      }

      const [existing] = await db
        .select()
        .from(certificates)
        .where(and(eq(certificates.userId, userId), eq(certificates.courseId, courseId)));
      if (existing && !existing.revokedAt) {
        return res.status(409).json({ message: "This student already has a certificate for this course." });
      }
      if (existing) {
        const [cert] = await db
          .update(certificates)
          .set({ revokedAt: null, issuedBy: me.id, issuedAt: new Date() })
          .where(eq(certificates.id, existing.id))
          .returning();
        return res.json({ certificate: publicCert(cert, req), reissued: true });
      }
      const cert = await insertCertificate({
        userId,
        courseId,
        tenantId: me.tenantId,
        studentName: fullName(row.student),
        courseTitle: row.course.title,
        issuedAt: new Date(),
        issuedBy: me.id,
      });
      res.status(201).json({ certificate: publicCert(cert, req) });
    } catch (error) {
      fail(res, error, "issue the certificate");
    }
  });

  app.post("/api/admin/certificates/:id/revoke", requireAdmin, async (req, res) => {
    try {
      const me = req.user as User;
      const id = Number(req.params.id);
      const [cert] = await db
        .update(certificates)
        .set({ revokedAt: new Date() })
        .where(and(eq(certificates.id, id), eq(certificates.tenantId, me.tenantId)))
        .returning();
      if (!cert) return res.status(404).json({ message: "Certificate not found." });
      res.json({ certificate: publicCert(cert, req) });
    } catch (error) {
      fail(res, error, "revoke the certificate");
    }
  });
}
