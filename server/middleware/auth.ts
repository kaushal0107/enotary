import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../lib/errors.js";
import { readToken } from "../services/auth.js";
import type { Role, SessionUser } from "../lib/types.js";

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw ApiError.unauthorized();
    req.user = readToken(header.slice(7).trim());
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden("This area is for notaries only."));
    }
    next();
  };
}

export function currentUser(req: Request): SessionUser {
  if (!req.user) throw ApiError.unauthorized();
  return req.user;
}
