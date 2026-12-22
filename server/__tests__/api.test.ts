import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import { createApp } from "../app.js";
import { db } from "../db/index.js";
import { serviceCatalogue } from "../db/service-catalogue.js";
import { generateChecksum } from "../services/paytm.js";

let server: Server;
let base: string;
let citizenToken: string;
let otherToken: string;
let notaryToken: string;

async function call(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function upload(requestId: number, token: string, content: string, name = "draft.pdf") {
  const form = new FormData();
  form.append("file", new Blob([content], { type: "application/pdf" }), name);
  form.append("kind", "draft");
  const response = await fetch(`${base}/api/requests/${requestId}/documents`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

beforeAll(async () => {
  await db("audit_log").del();
  await db("payments").del();
  await db("documents").del();
  await db("requests").del();
  await db("users").whereIn("email", ["t-citizen@example.com", "t-other@example.com", "t-notary@example.com"]).del();

  // The lifecycle test needs the service catalogue; upsert it so the suite
  // runs against a freshly migrated database without `npm run seed`.
  await db("notary_services")
    .insert(serviceCatalogue.map((service) => ({ ...service, active: true })))
    .onConflict("slug")
    .merge();

  const hash = await bcrypt.hash("password123", 10);
  await db("users").insert([
    { email: "t-notary@example.com", password_hash: hash, full_name: "Test Notary", phone: "+91 90000 00000", role: "notary" },
  ]);

  server = createApp().listen(0);
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

  const citizen = await call("/api/auth/register", {
    method: "POST",
    body: { fullName: "Test Citizen", email: "t-citizen@example.com", phone: "+91 91111 11111", password: "password123" },
  });
  citizenToken = citizen.body.token;

  const other = await call("/api/auth/register", {
    method: "POST",
    body: { fullName: "Other Person", email: "t-other@example.com", phone: "+91 92222 22222", password: "password123" },
  });
  otherToken = other.body.token;

  const notary = await call("/api/auth/login", {
    method: "POST",
    body: { email: "t-notary@example.com", password: "password123" },
  });
  notaryToken = notary.body.token;
});

afterAll(async () => {
  server?.close();
  await db.destroy();
});

describe("auth", () => {
  it("refuses a duplicate email", async () => {
    const { status } = await call("/api/auth/register", {
      method: "POST",
      body: { fullName: "Dup", email: "t-citizen@example.com", phone: "+91 93333 33333", password: "password123" },
    });
    expect(status).toBe(409);
  });

  it("refuses a wrong password and a short one", async () => {
    const wrong = await call("/api/auth/login", {
      method: "POST",
      body: { email: "t-citizen@example.com", password: "not-the-password" },
    });
    expect(wrong.status).toBe(401);

    const short = await call("/api/auth/register", {
      method: "POST",
      body: { fullName: "Short", email: "short@example.com", phone: "+91 94444 44444", password: "abc" },
    });
    expect(short.status).toBe(422);
  });

  it("keeps the citizen out of the notary queue", async () => {
    const { status } = await call("/api/requests/queue", { token: citizenToken });
    expect(status).toBe(403);
    const allowed = await call("/api/requests/queue", { token: notaryToken });
    expect(allowed.status).toBe(200);
  });
});

describe("notarisation lifecycle", () => {
  it("runs draft to approved and refuses every shortcut", async () => {
    const services = await call("/api/services");
    expect(services.body.items.length).toBeGreaterThan(0);

    const created = await call("/api/requests", {
      method: "POST",
      token: citizenToken,
      body: {
        serviceSlug: "affidavit",
        applicantName: "Test Citizen",
        applicantPhone: "+91 91111 11111",
        purpose: "Address proof affidavit for a bank account application.",
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("draft");
    expect(created.body.reference).toMatch(/^EN-\d{4}-[0-9A-F]{6}$/);
    const id = created.body.id;

    const noDocs = await call(`/api/requests/${id}/submit`, { method: "POST", token: citizenToken });
    expect(noDocs.status).toBe(400);

    const stranger = await call(`/api/requests/${id}`, { token: otherToken });
    expect(stranger.status).toBe(403);

    const uploaded = await upload(id, citizenToken, "pretend pdf bytes");
    expect(uploaded.status).toBe(201);

    const duplicate = await upload(id, citizenToken, "pretend pdf bytes");
    expect(duplicate.status).toBe(409);

    const submitted = await call(`/api/requests/${id}/submit`, { method: "POST", token: citizenToken });
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe("awaiting_payment");

    const lateUpload = await upload(id, citizenToken, "another file", "extra.pdf");
    expect(lateUpload.status).toBe(409);

    const earlyApprove = await call(`/api/requests/${id}/approve`, {
      method: "POST",
      token: notaryToken,
      body: {},
    });
    expect(earlyApprove.status).toBe(409);

    const started = await call("/api/payments/start", {
      method: "POST",
      token: citizenToken,
      body: { requestId: id },
    });
    expect(started.status).toBe(200);
    expect(started.body.params.CHECKSUMHASH).toBeTruthy();
    const orderId = started.body.params.ORDER_ID;

    const forged = await call("/api/payments/callback", {
      method: "POST",
      body: {
        ORDERID: orderId,
        TXNID: "T1",
        STATUS: "TXN_SUCCESS",
        CHECKSUMHASH: Buffer.from("forged-checksum-of-plausible-length").toString("base64"),
      },
    });
    expect(forged.status).toBe(401);

    const stillAwaiting = await call(`/api/requests/${id}`, { token: citizenToken });
    expect(stillAwaiting.body.status).toBe("awaiting_payment");

    const payload: Record<string, string> = {
      ORDERID: orderId,
      TXNID: "TXN-TEST-1",
      STATUS: "TXN_SUCCESS",
      TXNAMOUNT: "250.00",
      RESPCODE: "01",
      RESPMSG: "Txn Success",
    };
    payload.CHECKSUMHASH = generateChecksum(payload);

    const callback = await call("/api/payments/callback", { method: "POST", body: payload });
    expect(callback.status).toBe(200);
    expect(callback.body.status).toBe("paid");

    const replay = await call("/api/payments/callback", { method: "POST", body: payload });
    expect(replay.body.status).toBe("already_recorded");

    const inReview = await call(`/api/requests/${id}`, { token: citizenToken });
    expect(inReview.body.status).toBe("in_review");

    const citizenApprove = await call(`/api/requests/${id}/approve`, {
      method: "POST",
      token: citizenToken,
      body: {},
    });
    expect(citizenApprove.status).toBe(403);

    const rejectNoReason = await call(`/api/requests/${id}/reject`, {
      method: "POST",
      token: notaryToken,
      body: { note: "no" },
    });
    expect(rejectNoReason.status).toBe(422);

    const approved = await call(`/api/requests/${id}/approve`, {
      method: "POST",
      token: notaryToken,
      body: { note: "Identity verified against the submitted ID." },
    });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe("approved");

    const again = await call(`/api/requests/${id}/approve`, {
      method: "POST",
      token: notaryToken,
      body: {},
    });
    expect(again.status).toBe(409);

    const actions = approved.body.timeline.map((entry: { action: string }) => entry.action);
    expect(actions).toEqual([
      "created",
      "submitted",
      "payment_received",
      "approved",
      "attestation_issued",
    ]);

    const attestation = approved.body.documents.find(
      (doc: { kind: string }) => doc.kind === "attestation",
    );
    expect(attestation).toBeTruthy();
    expect(attestation.mime_type).toBe("application/pdf");
    expect(attestation.size_bytes).toBeGreaterThan(1000);

    const download = await fetch(`${base}/api/documents/${attestation.id}`, {
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("application/pdf");
    const bytes = Buffer.from(await download.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");

    const strangerDownload = await fetch(`${base}/api/documents/${attestation.id}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    expect(strangerDownload.status).toBe(403);
  });
});

describe("mock payment provider", () => {
  it("completes a payment the way the browser does when Paytm is not configured", async () => {
    const created = await call("/api/requests", {
      method: "POST",
      token: citizenToken,
      body: {
        serviceSlug: "affidavit",
        applicantName: "Test Citizen",
        applicantPhone: "+91 91111 11111",
        purpose: "Affidavit paid through the mock payment provider.",
      },
    });
    expect(created.status).toBe(201);
    const id = created.body.id;

    expect((await upload(id, citizenToken, "mock payment draft")).status).toBe(201);
    expect((await call(`/api/requests/${id}/submit`, { method: "POST", token: citizenToken })).status).toBe(200);

    const early = await call("/api/payments/mock/complete", {
      method: "POST",
      token: citizenToken,
      body: { requestId: id },
    });
    expect(early.status).toBe(409);

    const started = await call("/api/payments/start", {
      method: "POST",
      token: citizenToken,
      body: { requestId: id },
    });
    expect(started.status).toBe(200);
    expect(started.body.configured).toBe(false);

    // The old browser flow reused the transaction-request checksum for the
    // callback; it must not verify.
    const reused = await call("/api/payments/callback", {
      method: "POST",
      body: {
        ORDERID: started.body.params.ORDER_ID,
        TXNID: "SIM-REUSED",
        STATUS: "TXN_SUCCESS",
        TXNAMOUNT: started.body.params.TXN_AMOUNT,
        RESPCODE: "01",
        RESPMSG: "Txn Success",
        CHECKSUMHASH: started.body.params.CHECKSUMHASH,
      },
    });
    expect(reused.status).toBe(401);

    const stranger = await call("/api/payments/mock/complete", {
      method: "POST",
      token: otherToken,
      body: { requestId: id },
    });
    expect(stranger.status).toBe(403);

    const completed = await call("/api/payments/mock/complete", {
      method: "POST",
      token: citizenToken,
      body: { requestId: id },
    });
    expect(completed.status).toBe(200);
    expect(completed.body).toEqual({ status: "paid", requestId: id });

    const inReview = await call(`/api/requests/${id}`, { token: citizenToken });
    expect(inReview.body.status).toBe("in_review");
    expect(inReview.body.payments[0].status).toBe("paid");

    const again = await call("/api/payments/mock/complete", {
      method: "POST",
      token: citizenToken,
      body: { requestId: id },
    });
    expect(again.status).toBe(409);
  });
});
