export type Role = "citizen" | "notary";

export type RequestStatus =
  | "draft"
  | "awaiting_payment"
  | "in_review"
  | "approved"
  | "rejected"
  | "cancelled";

export interface SessionUser {
  id: number;
  email: string;
  role: Role;
  fullName: string;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: SessionUser;
  }
}
