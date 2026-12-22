import crypto from "node:crypto";
import { db } from "../db/index.js";
import { ApiError } from "../lib/errors.js";
import type { RequestStatus, SessionUser } from "../lib/types.js";
import { generateAttestation } from "./attestation.js";

const TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  draft: ["awaiting_payment", "cancelled"],
  awaiting_payment: ["in_review", "cancelled"],
  in_review: ["approved", "rejected"],
  approved: [],
  rejected: [],
  cancelled: [],
};

export function assertTransition(from: RequestStatus, to: RequestStatus) {
  if (!TRANSITIONS[from].includes(to)) {
    throw ApiError.conflict(`A ${from.replace("_", " ")} request cannot become ${to.replace("_", " ")}.`);
  }
}

function reference(): string {
  const year = new Date().getFullYear();
  return `EN-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

async function audit(requestId: number, actorId: number | null, action: string, note?: string) {
  await db("audit_log").insert({ request_id: requestId, actor_id: actorId, action, note: note ?? null });
}

export async function listServices() {
  const rows = await db("notary_services").where({ active: true }).orderBy("name");
  return rows.map((row) => ({
    ...row,
    required_documents:
      typeof row.required_documents === "string"
        ? JSON.parse(row.required_documents)
        : row.required_documents,
  }));
}

export async function createRequest(user: SessionUser, input: {
  serviceSlug: string;
  applicantName: string;
  applicantPhone: string;
  purpose: string;
}) {
  const service = await db("notary_services").where({ slug: input.serviceSlug, active: true }).first();
  if (!service) throw ApiError.notFound("That service is not available.");

  const [id] = await db("requests").insert({
    reference: reference(),
    user_id: user.id,
    service_id: service.id,
    status: "draft",
    applicant_name: input.applicantName,
    applicant_phone: input.applicantPhone,
    purpose: input.purpose,
    fee_amount: service.fee_amount,
  });

  await audit(id, user.id, "created");
  return getRequest(id, user);
}

export async function getRequest(id: number, user: SessionUser) {
  const row = await db("requests as r")
    .join("notary_services as s", "s.id", "r.service_id")
    .where("r.id", id)
    .select("r.*", "s.name as service_name", "s.slug as service_slug", "s.turnaround_days")
    .first();

  if (!row) throw ApiError.notFound("That request does not exist.");
  if (user.role !== "notary" && row.user_id !== user.id) {
    throw ApiError.forbidden("That request is not yours.");
  }

  const [documents, payments, timeline] = await Promise.all([
    db("documents").where({ request_id: id }).orderBy([{ column: "uploaded_at" }, { column: "id" }]),
    db("payments").where({ request_id: id }).orderBy([{ column: "created_at" }, { column: "id" }]),
    db("audit_log").where({ request_id: id }).orderBy([{ column: "created_at" }, { column: "id" }]),
  ]);

  return { ...row, documents, payments, timeline };
}

export async function listMine(user: SessionUser) {
  return db("requests as r")
    .join("notary_services as s", "s.id", "r.service_id")
    .where("r.user_id", user.id)
    .orderBy("r.created_at", "desc")
    .select("r.*", "s.name as service_name");
}

export async function listQueue() {
  return db("requests as r")
    .join("notary_services as s", "s.id", "r.service_id")
    .join("users as u", "u.id", "r.user_id")
    .whereIn("r.status", ["in_review", "approved", "rejected"])
    .orderBy([{ column: "r.status", order: "asc" }, { column: "r.submitted_at", order: "asc" }])
    .select("r.*", "s.name as service_name", "u.email as applicant_email");
}

async function ownedRequest(id: number, user: SessionUser) {
  const row = await db("requests").where({ id }).first();
  if (!row) throw ApiError.notFound("That request does not exist.");
  if (row.user_id !== user.id) throw ApiError.forbidden("That request is not yours.");
  return row;
}

export async function submitForPayment(id: number, user: SessionUser) {
  const row = await ownedRequest(id, user);
  assertTransition(row.status, "awaiting_payment");

  const documentCount = await db("documents").where({ request_id: id }).count({ count: "*" }).first();
  if (Number(documentCount?.count ?? 0) === 0) {
    throw ApiError.badRequest("Attach at least one document before submitting.");
  }

  await db("requests").where({ id }).update({
    status: "awaiting_payment",
    submitted_at: db.fn.now(),
    updated_at: db.fn.now(),
  });
  await audit(id, user.id, "submitted");
  return getRequest(id, user);
}

export async function cancel(id: number, user: SessionUser) {
  const row = await ownedRequest(id, user);
  assertTransition(row.status, "cancelled");
  await db("requests").where({ id }).update({ status: "cancelled", updated_at: db.fn.now() });
  await audit(id, user.id, "cancelled");
  return getRequest(id, user);
}

export async function moveToReview(id: number) {
  const row = await db("requests").where({ id }).first();
  if (!row) throw ApiError.notFound("That request does not exist.");
  if (row.status === "in_review") return row;
  assertTransition(row.status, "in_review");
  await db("requests").where({ id }).update({ status: "in_review", updated_at: db.fn.now() });
  await audit(id, null, "payment_received");
  return db("requests").where({ id }).first();
}

export async function decide(
  id: number,
  notary: SessionUser,
  outcome: "approved" | "rejected",
  note?: string,
) {
  const row = await db("requests").where({ id }).first();
  if (!row) throw ApiError.notFound("That request does not exist.");
  assertTransition(row.status, outcome);

  const decidedAt = new Date();

  await db("requests").where({ id }).update({
    status: outcome,
    assigned_notary_id: notary.id,
    decision_note: note ?? null,
    decided_at: decidedAt,
    updated_at: db.fn.now(),
  });
  await audit(id, notary.id, outcome, note);

  if (outcome === "approved") {
    const service = await db("notary_services").where({ id: row.service_id }).first();
    const documents = await db("documents")
      .where({ request_id: id })
      .whereNot({ kind: "attestation" })
      .select("original_name", "checksum");

    await generateAttestation({
      requestId: id,
      reference: row.reference,
      serviceName: service?.name ?? "Notarisation",
      applicantName: row.applicant_name,
      purpose: row.purpose,
      notaryName: notary.fullName,
      documents,
      decidedAt,
    });
    await audit(id, notary.id, "attestation_issued");
  }

  return getRequest(id, notary);
}
