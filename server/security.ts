/**
 * Two small guards: headers that tell the browser what a page may do, and a limit on wrong passwords.
 * Counts live in memory, so they start again when the server restarts and are kept per server process.
 */
import type { NextFunction, Request, Response } from "express";

const production = process.env.NODE_ENV === "production";

/** Everything the pages load from other sites. A new outside script, font or video site must be added here. */
const PAGE_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' data: blob: https://*.razorpay.com",
  "worker-src 'self' blob:",
  "frame-src 'self' https:", // lesson videos and documents can come from any https site
  "form-action 'self' https://*.razorpay.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join("; ");

export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.removeHeader("X-Powered-By");
  if (req.path.startsWith("/uploads/")) {
    // An uploaded file must never run as a page of this site
    res.setHeader("Content-Security-Policy", "script-src 'none'; object-src 'none'; frame-ancestors 'self'");
  } else if (production) {
    // Not in development: Vite's live reload needs inline scripts
    res.setHeader("Content-Security-Policy", PAGE_POLICY);
  }
  if (production && req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000");
  next();
}

const WINDOW_MS = 15 * 60_000;
const LIMITS = {
  pair: 5, // one username from one address
  user: 30, // one username from anywhere
  ip: 60, // one address, any username; high because a whole classroom can share one
};
const tries = new Map<string, { count: number; until: number }>();

setInterval(() => {
  const now = Date.now();
  tries.forEach((t, key) => t.until <= now && tries.delete(key));
}, WINDOW_MS).unref();

const cleanName = (username: string) => username.trim().toLowerCase();

function loginKeys(req: Request) {
  const user = cleanName(req.body.username);
  const ip = req.ip || "unknown";
  return [
    { key: `pair:${ip}:${user}`, max: LIMITS.pair },
    { key: `user:${user}`, max: LIMITS.user },
    { key: `ip:${ip}`, max: LIMITS.ip },
  ];
}

/** Counts the try before the password is checked, so many tries sent at once cannot slip past. */
export function limitLogin(req: Request, res: Response, next: NextFunction) {
  const { username, password } = req.body ?? {};
  if (typeof username !== "string" || typeof password !== "string" || !username || !password || username.length > 200 || password.length > 200) {
    return res.status(400).json({ message: "Enter your username and password." });
  }
  const now = Date.now();
  const keys = loginKeys(req);
  const blockedUntil = Math.max(
    0,
    ...keys.map(({ key, max }) => {
      const t = tries.get(key);
      return t && t.until > now && t.count >= max ? t.until : 0;
    }),
  );
  if (blockedUntil) {
    const minutes = Math.ceil((blockedUntil - now) / 60_000);
    res.setHeader("Retry-After", String(Math.ceil((blockedUntil - now) / 1000)));
    return res.status(429).json({
      message: `Too many wrong tries. Wait ${minutes} ${minutes === 1 ? "minute" : "minutes"}, or use "Forgot password".`,
    });
  }
  for (const { key } of keys) {
    const t = tries.get(key);
    if (t && t.until > now) t.count += 1;
    else tries.set(key, { count: 1, until: now + WINDOW_MS });
  }
  next();
}

/** A right password: forget this person's tries, and take their own one back off the shared address. */
export function loginWorked(req: Request) {
  const [pair, user, ip] = loginKeys(req);
  tries.delete(pair.key);
  tries.delete(user.key);
  const shared = tries.get(ip.key);
  if (shared) shared.count -= 1;
}

/** After a password reset the person must be able to sign in straight away. */
export function unlockLogin(username: string) {
  const name = cleanName(username);
  Array.from(tries.keys()).forEach((key) => {
    if (key === `user:${name}` || (key.startsWith("pair:") && key.endsWith(`:${name}`))) tries.delete(key);
  });
}
