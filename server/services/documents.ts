import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "../db/index.js";
import { ApiError } from "../lib/errors.js";
import type { SessionUser } from "../lib/types.js";

const uploadDir = process.env.UPLOAD_DIR ?? "./uploads";
const allowed = new Set(["application/pdf", "image/jpeg", "image/png"]);

export async function attachDocument(
  requestId: number,
  user: SessionUser,
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  kind: string,
) {
  const request = await db("requests").where({ id: requestId }).first();
  if (!request) throw ApiError.notFound("That request does not exist.");
  if (request.user_id !== user.id) throw ApiError.forbidden("That request is not yours.");
  if (request.status !== "draft") {
    throw ApiError.conflict("Documents can only be attached before submitting.");
  }
  if (!allowed.has(file.mimetype)) {
    throw ApiError.badRequest("Upload a PDF, JPEG or PNG.");
  }

  const checksum = crypto.createHash("sha256").update(file.buffer).digest("hex");
  const duplicate = await db("documents").where({ request_id: requestId, checksum }).first();
  if (duplicate) throw ApiError.conflict("That exact file is already attached.");

  const safeName = file.originalname.replace(/[^\w.-]/g, "_").slice(-80);
  const storageKey = `${requestId}/${Date.now()}-${safeName}`;
  const target = path.join(uploadDir, storageKey);

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, file.buffer);

  const [id] = await db("documents").insert({
    request_id: requestId,
    kind,
    original_name: file.originalname,
    mime_type: file.mimetype,
    size_bytes: file.size,
    storage_key: storageKey,
    checksum,
  });

  return db("documents").where({ id }).first();
}

export async function readDocument(documentId: number, user: SessionUser) {
  const row = await db("documents as d")
    .join("requests as r", "r.id", "d.request_id")
    .where("d.id", documentId)
    .select("d.*", "r.user_id")
    .first();

  if (!row) throw ApiError.notFound("That document does not exist.");
  if (user.role !== "notary" && row.user_id !== user.id) {
    throw ApiError.forbidden("That document is not yours.");
  }

  const buffer = await fs.readFile(path.join(uploadDir, row.storage_key));
  return { row, buffer };
}
