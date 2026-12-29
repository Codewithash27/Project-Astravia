import type { NextFunction, Request, Response } from "express";

export const isStaff = (user: { role: string } | undefined) => user?.role === "admin" || user?.role === "superadmin";

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ message: "Please sign in." });
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated() && isStaff(req.user)) return next();
  res.status(403).json({ message: "Only admins can do this." });
}
