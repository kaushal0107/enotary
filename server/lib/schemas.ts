import { z } from "zod";

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(190),
  phone: z
    .string()
    .trim()
    .regex(/^[+()\d][\d\s-]{7,}$/, "Enter a valid phone number."),
  password: z.string().min(8, "Use at least eight characters.").max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const requestCreateSchema = z.object({
  serviceSlug: z.string().trim().min(2).max(60),
  applicantName: z.string().trim().min(2).max(120),
  applicantPhone: z
    .string()
    .trim()
    .regex(/^[+()\d][\d\s-]{7,}$/, "Enter a valid phone number."),
  purpose: z.string().trim().min(15, "Describe why this needs notarising.").max(1000),
});

export const decisionSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

export const rejectSchema = z.object({
  note: z.string().trim().min(10, "Tell the applicant why.").max(1000),
});

export const paytmCallbackSchema = z.object({
  ORDERID: z.string().min(3),
  TXNID: z.string().min(1).optional(),
  STATUS: z.string().min(3),
  CHECKSUMHASH: z.string().min(8),
  TXNAMOUNT: z.string().optional(),
  RESPCODE: z.string().optional(),
  RESPMSG: z.string().optional(),
});
