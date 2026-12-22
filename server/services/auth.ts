import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "../db/index.js";
import { ApiError } from "../lib/errors.js";
import { getSecrets } from "../lib/secrets.js";
import type { Role, SessionUser } from "../lib/types.js";

const expiresIn = process.env.JWT_EXPIRES_IN ?? "7d";

export function issueToken(user: SessionUser): string {
  const payload = { sub: String(user.id), email: user.email, role: user.role, name: user.fullName };
  return jwt.sign(payload, getSecrets().jwtSecret, {
    expiresIn,
  } as jwt.SignOptions);
}

export function readToken(token: string): SessionUser {
  try {
    const payload = jwt.verify(token, getSecrets().jwtSecret) as jwt.JwtPayload;
    return {
      id: Number(payload.sub),
      email: String(payload.email),
      role: payload.role as Role,
      fullName: String(payload.name ?? ""),
    };
  } catch {
    throw ApiError.unauthorized("Your session has expired. Sign in again.");
  }
}

export async function register(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}) {
  const existing = await db("users").where({ email: input.email }).first();
  if (existing) throw ApiError.conflict("An account with that email already exists.");

  const passwordHash = await bcrypt.hash(input.password, 12);
  const [id] = await db("users").insert({
    email: input.email,
    password_hash: passwordHash,
    full_name: input.fullName,
    phone: input.phone,
    role: "citizen",
  });

  const user: SessionUser = { id, email: input.email, role: "citizen", fullName: input.fullName };
  return { user, token: issueToken(user) };
}

export async function login(email: string, password: string) {
  const row = await db("users").where({ email }).first();
  const hash = row?.password_hash ?? "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidiu";
  const valid = await bcrypt.compare(password, hash);

  if (!row || !valid) throw ApiError.unauthorized("Email or password is incorrect.");

  const user: SessionUser = {
    id: row.id,
    email: row.email,
    role: row.role,
    fullName: row.full_name,
  };
  return { user, token: issueToken(user) };
}
