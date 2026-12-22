import crypto from "node:crypto";
import { db } from "../db/index.js";
import { ApiError } from "../lib/errors.js";
import type { SessionUser } from "../lib/types.js";
import { buildTransactionParams, generateChecksum, isConfigured, verifyChecksum } from "./paytm.js";
import { moveToReview } from "./requests.js";

export async function startPayment(requestId: number, user: SessionUser) {
  const configured = isConfigured();
  const request = await db("requests").where({ id: requestId }).first();
  if (!request) throw ApiError.notFound("That request does not exist.");
  if (request.user_id !== user.id) throw ApiError.forbidden("That request is not yours.");
  if (request.status !== "awaiting_payment") {
    throw ApiError.conflict("This request is not awaiting payment.");
  }

  const existing = await db("payments")
    .where({ request_id: requestId })
    .whereIn("status", ["created", "paid"])
    .first();

  if (existing?.status === "paid") throw ApiError.conflict("This fee has already been paid.");

  const orderId = existing?.order_id ?? `ENO${requestId}${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  if (!existing) {
    await db("payments").insert({
      request_id: requestId,
      provider: configured ? "paytm" : "mock",
      order_id: orderId,
      amount: request.fee_amount,
      status: "created",
    });
  }

  return {
    configured,
    params: buildTransactionParams({
      orderId,
      amountPaise: request.fee_amount,
      customerId: String(user.id),
      email: user.email,
      phone: request.applicant_phone,
    }),
  };
}

export async function handleCallback(body: Record<string, string>) {
  const checksum = body.CHECKSUMHASH;
  if (!verifyChecksum(body, checksum)) {
    throw ApiError.unauthorized("Payment checksum did not verify.");
  }

  const payment = await db("payments").where({ order_id: body.ORDERID }).first();
  if (!payment) throw ApiError.notFound("Unknown order.");

  if (payment.status === "paid") {
    return { status: "already_recorded", requestId: payment.request_id };
  }

  const success = body.STATUS === "TXN_SUCCESS";

  await db("payments").where({ id: payment.id }).update({
    status: success ? "paid" : "failed",
    txn_id: body.TXNID ?? null,
    raw_response: JSON.stringify(body),
    updated_at: db.fn.now(),
  });

  if (success) await moveToReview(payment.request_id);

  return { status: success ? "paid" : "failed", requestId: payment.request_id };
}

/**
 * Completes a payment with the mock provider (development only). The server
 * signs the simulated callback itself and runs it through the same verified
 * handler as a real Paytm callback; the browser never handles a checksum.
 */
export async function completeMockPayment(requestId: number, user: SessionUser) {
  if (isConfigured()) throw ApiError.notFound("No such endpoint.");

  const request = await db("requests").where({ id: requestId }).first();
  if (!request) throw ApiError.notFound("That request does not exist.");
  if (request.user_id !== user.id) throw ApiError.forbidden("That request is not yours.");

  const payment = await db("payments")
    .where({ request_id: requestId, status: "created" })
    .orderBy("id", "desc")
    .first();
  if (!payment) throw ApiError.conflict("Start the payment before completing it.");

  const callback: Record<string, string> = {
    ORDERID: payment.order_id,
    TXNID: `SIM-${Date.now()}`,
    STATUS: "TXN_SUCCESS",
    TXNAMOUNT: (payment.amount / 100).toFixed(2),
    RESPCODE: "01",
    RESPMSG: "Txn Success",
  };
  callback.CHECKSUMHASH = generateChecksum(callback);
  return handleCallback(callback);
}
