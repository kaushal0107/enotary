/**
 * In-browser stand-in for the Express API, used only by the hosted demo build.
 *
 * It validates with the same Zod schemas as the server and enforces the same
 * request lifecycle, roles and document checks. Records live in localStorage,
 * uploaded files stay in memory, and payments are simulated.
 */
import { ZodError } from "zod";
import {
  decisionSchema,
  loginSchema,
  registerSchema,
  rejectSchema,
  requestCreateSchema,
} from "../../server/lib/schemas";
import { seed, type DemoData, type DemoRequest, type DemoUser, type RequestStatus } from "./seed";

const STORE_KEY = "enotary.demo-data.v1";
const MAX_UPLOAD = 8 * 1024 * 1024;
const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png"]);

export class DemoError extends Error {
  readonly status: number;
  readonly details?: Array<{ path: string; message: string }>;

  constructor(status: number, message: string, details?: Array<{ path: string; message: string }>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  draft: ["awaiting_payment", "cancelled"],
  awaiting_payment: ["in_review", "cancelled"],
  in_review: ["approved", "rejected"],
  approved: [],
  rejected: [],
  cancelled: [],
};

function load(): DemoData {
  try {
    const stored = localStorage.getItem(STORE_KEY);
    if (stored) return JSON.parse(stored) as DemoData;
  } catch {
    // Fall through to fresh sample data.
  }
  return seed();
}

let data = load();
const files = new Map<number, Blob>();

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    // Storage can be full or blocked; the demo still works for this visit.
  }
}

export function resetDemo() {
  data = seed();
  files.clear();
  save();
}

const now = () => new Date().toISOString();
const nextId = () => ++data.lastId;

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function session(user: DemoUser) {
  return { id: user.id, email: user.email, role: user.role, fullName: user.fullName };
}

function requireUser(token: string | null): DemoUser {
  const user = data.users.find((item) => `demo-${item.id}` === token);
  if (!user) throw new DemoError(401, "Your session has expired. Sign in again.");
  return user;
}

function requireNotary(token: string | null): DemoUser {
  const user = requireUser(token);
  if (user.role !== "notary") throw new DemoError(403, "This area is for notaries only.");
  return user;
}

function find(id: number): DemoRequest {
  const row = data.requests.find((item) => item.id === id);
  if (!row) throw new DemoError(404, "That request does not exist.");
  return row;
}

function owned(id: number, user: DemoUser): DemoRequest {
  const row = find(id);
  if (row.user_id !== user.id) throw new DemoError(403, "That request is not yours.");
  return row;
}

function move(row: DemoRequest, to: RequestStatus) {
  if (!TRANSITIONS[row.status].includes(to)) {
    const label = (status: string) => status.replace("_", " ");
    throw new DemoError(409, `A ${label(row.status)} request cannot become ${label(to)}.`);
  }
  row.status = to;
}

function audit(row: DemoRequest, action: string, note: string | null = null) {
  row.timeline.push({ id: nextId(), action, note, created_at: now() });
}

function register(body: unknown) {
  const input = registerSchema.parse(body);
  if (data.users.some((user) => user.email === input.email)) {
    throw new DemoError(409, "An account with that email already exists.");
  }
  // The password is checked for length and then dropped: a demo should not keep one.
  const user: DemoUser = {
    id: nextId(),
    email: input.email,
    fullName: input.fullName,
    role: "citizen",
  };
  data.users.push(user);
  return { user: session(user), token: `demo-${user.id}` };
}

function login(body: unknown) {
  const { email, password } = loginSchema.parse(body);
  const user = data.users.find((item) => item.email === email);
  if (!user || (user.seeded && password !== "password123")) {
    throw new DemoError(401, "Email or password is incorrect.");
  }
  return { user: session(user), token: `demo-${user.id}` };
}

function createRequest(user: DemoUser, body: unknown): DemoRequest {
  const input = requestCreateSchema.parse(body);
  const service = data.services.find((item) => item.slug === input.serviceSlug);
  if (!service) throw new DemoError(404, "That service is not available.");

  const code = Array.from(crypto.getRandomValues(new Uint8Array(3)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const row: DemoRequest = {
    id: nextId(),
    reference: `EN-${new Date().getFullYear()}-${code.toUpperCase()}`,
    user_id: user.id,
    status: "draft",
    service_name: service.name,
    applicant_name: input.applicantName,
    applicant_phone: input.applicantPhone,
    applicant_email: user.email,
    purpose: input.purpose,
    fee_amount: service.fee_amount,
    decision_note: null,
    submitted_at: null,
    created_at: now(),
    documents: [],
    payments: [],
    timeline: [],
  };
  data.requests.unshift(row);
  audit(row, "created");
  return row;
}

async function attach(row: DemoRequest, form: FormData | undefined) {
  const file = form?.get("file");
  if (!(file instanceof File)) throw new DemoError(400, "Choose a file to upload.");
  if (row.status !== "draft") {
    throw new DemoError(409, "Documents can only be attached before submitting.");
  }
  if (!ALLOWED.has(file.type)) throw new DemoError(400, "Upload a PDF, JPEG or PNG.");
  if (file.size > MAX_UPLOAD) throw new DemoError(413, "That file is too large.");

  const checksum = await sha256(await file.arrayBuffer());
  if (row.documents.some((doc) => doc.checksum === checksum)) {
    throw new DemoError(409, "That exact file is already attached.");
  }
  const document = {
    id: nextId(),
    original_name: file.name,
    mime_type: file.type,
    size_bytes: file.size,
    kind: "supporting",
    checksum,
  };
  row.documents.push(document);
  files.set(document.id, file);
  return document;
}

async function decide(row: DemoRequest, notary: DemoUser, outcome: "approved" | "rejected", note?: string) {
  move(row, outcome);
  row.decision_note = note ?? null;
  audit(row, outcome, note ?? null);
  if (outcome === "rejected") return row;

  const { buildCertificate } = await import("./certificate");
  const bytes = await buildCertificate({
    reference: row.reference,
    serviceName: row.service_name,
    applicantName: row.applicant_name,
    notaryName: notary.fullName,
    decidedAt: new Date(),
    documents: row.documents,
  });
  const buffer = new Uint8Array(bytes).buffer;
  const id = nextId();
  row.documents.push({
    id,
    original_name: `${row.reference}-attestation.pdf`,
    mime_type: "application/pdf",
    size_bytes: bytes.length,
    kind: "attestation",
    checksum: await sha256(buffer),
  });
  files.set(id, new Blob([buffer], { type: "application/pdf" }));
  audit(row, "attestation_issued");
  return row;
}

async function route(
  method: string,
  path: string,
  body: unknown,
  form: FormData | undefined,
  token: string | null,
): Promise<unknown> {
  const [resource, id, action] = path.split("/").filter(Boolean);

  if (resource === "auth") {
    if (id === "register") return register(body);
    if (id === "login") return login(body);
    if (id === "me") return { user: session(requireUser(token)) };
  }
  if (resource === "services") return { items: data.services };

  if (resource === "requests") {
    if (id === "queue") {
      requireNotary(token);
      const visible = data.requests.filter((row) =>
        ["in_review", "approved", "rejected"].includes(row.status),
      );
      visible.sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""));
      return { items: visible };
    }

    const user = requireUser(token);
    if (id === "mine") return { items: data.requests.filter((row) => row.user_id === user.id) };
    if (method === "POST" && !id) return createRequest(user, body);

    const requestId = Number(id);
    if (method === "GET") return user.role === "notary" ? find(requestId) : owned(requestId, user);

    if (action === "documents") return attach(owned(requestId, user), form);
    if (action === "submit") {
      const row = owned(requestId, user);
      if (row.documents.length === 0) {
        throw new DemoError(400, "Attach at least one document before submitting.");
      }
      move(row, "awaiting_payment");
      row.submitted_at = now();
      audit(row, "submitted");
      return row;
    }
    if (action === "cancel") {
      const row = owned(requestId, user);
      move(row, "cancelled");
      audit(row, "cancelled");
      return row;
    }
    if (action === "approve") {
      const notary = requireNotary(token);
      return decide(find(requestId), notary, "approved", decisionSchema.parse(body ?? {}).note);
    }
    if (action === "reject") {
      const notary = requireNotary(token);
      return decide(find(requestId), notary, "rejected", rejectSchema.parse(body ?? {}).note);
    }
  }

  if (resource === "payments" && id === "mock") {
    const { requestId } = body as { requestId: number };
    const row = owned(requestId, requireUser(token));
    move(row, "in_review");
    row.payments.push({
      id: nextId(),
      order_id: `DEMO-${row.id}`,
      status: "paid",
      amount: row.fee_amount,
    });
    audit(row, "payment_received");
    return row;
  }

  throw new DemoError(404, "No such endpoint.");
}

export async function demoRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; form?: FormData },
  token: string | null,
): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  try {
    const result = await route(options.method ?? "GET", path, options.body, options.form, token);
    save();
    return structuredClone(result) as T;
  } catch (error) {
    if (error instanceof ZodError) {
      throw new DemoError(
        422,
        "Please check the submitted values.",
        error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
      );
    }
    throw error;
  }
}

export async function demoFile(id: number, token: string | null): Promise<Blob> {
  const user = requireUser(token);
  const row = data.requests.find((item) => item.documents.some((doc) => doc.id === id));
  if (!row) throw new DemoError(404, "That document does not exist.");
  if (user.role !== "notary" && row.user_id !== user.id) {
    throw new DemoError(403, "That document is not yours.");
  }
  const file = files.get(id);
  if (!file) {
    throw new DemoError(404, "Demo files are not kept after a page reload, so this one can't be opened.");
  }
  return file;
}
