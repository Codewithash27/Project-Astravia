/**
 * Self-service "Forgot password" by email.
 *
 * POST /api/auth/forgot-password { identifier }  username or email; always answers the same way
 * GET  /api/auth/reset-password/:token           is this link still usable?
 * POST /api/auth/reset-password { token, password }
 *
 * Only a SHA-256 hash of each token is stored. Links expire after 30 minutes, work once, and a new
 * request cancels older unused links for that user. Requests are rate-limited per IP.
 */
import type { Express, Request } from "express";
import { createHash, randomBytes } from "crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "./db";
import { passwordResetTokens, users, type User } from "@shared/schema";
import { hashPassword } from "./auth";
import { unlockLogin } from "./security";
import { mailMode, passwordResetEmail, sendMail } from "./mailer";

const LINK_MINUTES = 30;
const WINDOW_MS = 15 * 60_000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, { count: number; start: number }>();

function limited(key: string) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || now - entry.start > WINDOW_MS) {
    hits.set(key, { count: 1, start: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function appUrl(req: Request) {
  const base = process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get("host")}`;
  return base.replace(/\/+$/, "");
}

async function findUsable(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const [row] = await db
    .select({ id: passwordResetTokens.id, userId: passwordResetTokens.userId, firstName: users.firstName, username: users.username })
    .from(passwordResetTokens)
    .innerJoin(users, eq(users.id, passwordResetTokens.userId))
    .where(
      and(
        eq(passwordResetTokens.tokenHash, sha256(token)),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}

export function registerPasswordResetRoutes(app: Express) {
  app.post("/api/auth/forgot-password", async (req, res) => {
    // Without a mail key nothing is really sent, so don't tell the user to check their inbox.
    const generic =
      mailMode() === "console"
        ? { sent: false, message: "Test mode: email isn't connected yet, so no email was sent. The reset link is in the server window." }
        : { sent: true, message: "If that account exists and has an email, we've sent a link to reset the password." };
    try {
      const ip = req.ip || "unknown";
      if (limited(`ip:${ip}`)) {
        return res.status(429).json({ message: "Too many requests. Please wait a few minutes and try again." });
      }
      const identifier = String(req.body?.identifier ?? "").trim();
      if (!identifier || identifier.length > 200) {
        return res.status(400).json({ message: "Enter your username or email." });
      }
      if (mailMode() === "off") {
        return res.status(503).json({ message: "Password reset by email isn't set up yet. Ask your admin to reset it." });
      }

      const byEmail = identifier.includes("@");
      const matches: User[] = await db
        .select()
        .from(users)
        .where(
          byEmail
            ? sql`lower(${users.email}) = lower(${identifier})`
            : sql`lower(${users.username}) = lower(${identifier})`,
        )
        .limit(5);

      for (const user of matches) {
        if (!user.email || !user.email.includes("@")) continue;
        if (limited(`user:${user.id}`)) continue;
        const token = randomBytes(32).toString("hex");
        await db
          .update(passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));
        await db.insert(passwordResetTokens).values({
          userId: user.id,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000),
        });
        const link = `${appUrl(req)}/reset-password?token=${token}`;
        await sendMail({ to: user.email, ...passwordResetEmail(user.firstName || user.username, link, LINK_MINUTES) });
      }
      res.json(generic);
    } catch (error) {
      console.error("forgot-password failed:", error instanceof Error ? error.message : error);
      res.status(500).json({ message: "Couldn't send the email right now. Please try again later." });
    }
  });

  app.get("/api/auth/reset-password/:token", async (req, res) => {
    try {
      const row = await findUsable(String(req.params.token));
      res.set("Cache-Control", "no-store");
      res.json(row ? { valid: true, firstName: row.firstName } : { valid: false });
    } catch {
      res.status(500).json({ valid: false });
    }
  });

  app.post("/api/auth/reset-password", async (req, res) => {
    try {
      const ip = req.ip || "unknown";
      if (limited(`reset:${ip}`)) {
        return res.status(429).json({ message: "Too many attempts. Please wait a few minutes." });
      }
      const token = String(req.body?.token ?? "");
      const password = String(req.body?.password ?? "");
      if (password.length < 6) return res.status(400).json({ message: "Use at least 6 characters." });

      const row = await findUsable(token);
      if (!row) return res.status(400).json({ message: "This link has expired or was already used. Ask for a new one." });

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ password: await hashPassword(password), mustChangePassword: false })
          .where(eq(users.id, row.userId));
        await tx
          .update(passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(and(eq(passwordResetTokens.userId, row.userId), isNull(passwordResetTokens.usedAt)));
      });
      unlockLogin(row.username);
      res.json({ message: "Password updated. You can sign in now." });
    } catch (error) {
      console.error("reset-password failed:", error instanceof Error ? error.message : error);
      res.status(500).json({ message: "Couldn't update the password. Please try again." });
    }
  });
}
