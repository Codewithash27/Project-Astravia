/**
 * Minimal mailer over HTTPS (no extra npm package).
 *
 * Provider is picked from the environment:
 *   BREVO_API_KEY  -> Brevo transactional API (free plan: 300 emails/day)
 *   RESEND_API_KEY -> Resend API (free plan: 100 emails/day, 3,000/month)
 *   MAIL_FROM      -> sender, e.g. "Astralis <no-reply@yourdomain.com>" (must be a verified sender/domain)
 *
 * With no key set and NODE_ENV !== "production", the email is printed to the server console instead of
 * being sent, so the flow can be tested without a mail account. In production a missing key is an error.
 */
import { BRAND, BRAND_PARTS } from "@shared/brand";
export type Mail = { to: string; subject: string; text: string; html: string };

export class MailNotConfiguredError extends Error {
  constructor() {
    super("Email is not set up on this server.");
  }
}

function parseFrom(raw: string) {
  const match = raw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return match ? { name: match[1] || BRAND, email: match[2] } : { name: BRAND, email: raw.trim() };
}

export function mailMode(): "brevo" | "resend" | "console" | "off" {
  if (process.env.BREVO_API_KEY) return "brevo";
  if (process.env.RESEND_API_KEY) return "resend";
  return process.env.NODE_ENV === "production" ? "off" : "console";
}

export async function sendMail(mail: Mail) {
  const mode = mailMode();
  const from = process.env.MAIL_FROM || `${BRAND} <no-reply@example.com>`;

  if (mode === "off") throw new MailNotConfiguredError();

  if (mode === "console") {
    console.log(`\n[mail:console] To: ${mail.to}\n[mail:console] Subject: ${mail.subject}\n${mail.text}\n`);
    return;
  }

  const res =
    mode === "brevo"
      ? await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            sender: parseFrom(from),
            to: [{ email: mail.to }],
            subject: mail.subject,
            htmlContent: mail.html,
            textContent: mail.text,
          }),
        })
      : await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${process.env.RESEND_API_KEY!}`, "content-type": "application/json" },
          body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
        });

  if (!res.ok) {
    // Never log the API key; the provider's error body is safe to log.
    const detail = await res.text().catch(() => "");
    throw new Error(`Email provider ${mode} returned ${res.status}: ${detail.slice(0, 300)}`);
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function passwordResetEmail(name: string, link: string, minutes: number): Omit<Mail, "to"> {
  const safeName = escapeHtml(name);
  const safeLink = escapeHtml(link);
  return {
    subject: `Reset your ${BRAND} password`,
    text: `Hi ${name},\n\nUse this link to set a new ${BRAND} password. It works once and expires in ${minutes} minutes:\n${link}\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same.`,
    html: `<div style="font-family:Arial,sans-serif;background:#07070c;padding:32px;color:#f3f2fa">
  <div style="max-width:480px;margin:0 auto;background:#11111b;border:1px solid #2a2a3a;border-radius:20px;padding:28px">
    <p style="margin:0 0 6px;font-size:22px;font-weight:bold">${BRAND_PARTS[0]}<span style="color:#d4ff3f;font-style:italic">${BRAND_PARTS[1]}</span></p>
    <h1 style="margin:16px 0 8px;font-size:22px">Reset your password</h1>
    <p style="color:#a3a1b8;line-height:1.5">Hi ${safeName}, tap the button to choose a new password. The link works once and expires in ${minutes} minutes.</p>
    <p style="margin:24px 0"><a href="${safeLink}" style="background:#d4ff3f;color:#0a0a0f;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:99px;display:inline-block">Set a new password</a></p>
    <p style="color:#a3a1b8;font-size:12px;line-height:1.5">If you didn't ask for this, ignore this email. Your password stays the same.</p>
  </div>
</div>`,
  };
}
