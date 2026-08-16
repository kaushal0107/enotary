import crypto from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db } from "../db/index.js";
import { storage } from "../lib/storage.js";

const INK = rgb(0.08, 0.1, 0.14);
const MUTED = rgb(0.42, 0.46, 0.54);
const SEAL = rgb(0.18, 0.37, 0.82);

interface AttestationInput {
  requestId: number;
  reference: string;
  serviceName: string;
  applicantName: string;
  purpose: string;
  notaryName: string;
  documents: Array<{ original_name: string; checksum: string }>;
  decidedAt: Date;
}

function wrap(text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > max) {
      if (current) lines.push(current.trim());
      current = word;
    } else {
      current += ` ${word}`;
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines;
}

export async function generateAttestation(input: AttestationInput) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  const { width, height } = page.getSize();
  const margin = 56;
  let y = height - margin;

  page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: SEAL });

  page.drawText("CERTIFICATE OF NOTARISATION", {
    x: margin,
    y: y - 24,
    size: 20,
    font: serifBold,
    color: INK,
  });
  y -= 52;

  page.drawText(input.reference, { x: margin, y, size: 11, font: mono, color: MUTED });
  y -= 34;

  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1,
    color: rgb(0.85, 0.87, 0.9),
  });
  y -= 30;

  const rows: Array<[string, string]> = [
    ["Service", input.serviceName],
    ["Applicant", input.applicantName],
    ["Notarised by", input.notaryName],
    ["Date", input.decidedAt.toISOString().slice(0, 10)],
  ];

  for (const [label, value] of rows) {
    page.drawText(label.toUpperCase(), { x: margin, y, size: 8, font: serif, color: MUTED });
    page.drawText(value, { x: margin + 130, y, size: 12, font: serifBold, color: INK });
    y -= 26;
  }

  y -= 14;
  page.drawText("PURPOSE", { x: margin, y, size: 8, font: serif, color: MUTED });
  y -= 16;
  for (const line of wrap(input.purpose, 82)) {
    page.drawText(line, { x: margin, y, size: 11, font: serif, color: INK });
    y -= 16;
  }

  y -= 20;
  page.drawText("DOCUMENTS ATTESTED", { x: margin, y, size: 8, font: serif, color: MUTED });
  y -= 18;

  for (const doc of input.documents) {
    page.drawText(doc.original_name.slice(0, 60), {
      x: margin,
      y,
      size: 11,
      font: serif,
      color: INK,
    });
    y -= 14;
    page.drawText(`sha256 ${doc.checksum}`, { x: margin, y, size: 7.5, font: mono, color: MUTED });
    y -= 22;
  }

  y -= 10;
  const statement =
    "The documents listed above were submitted electronically, verified against the " +
    "applicant's identity, and attested by the notary named on this certificate. Each " +
    "checksum fixes the exact file that was reviewed; a file that does not hash to the " +
    "same value is not the document that was attested.";
  for (const line of wrap(statement, 84)) {
    page.drawText(line, { x: margin, y, size: 10, font: serif, color: MUTED });
    y -= 15;
  }

  const sealY = margin + 78;
  page.drawCircle({
    x: width - margin - 52,
    y: sealY,
    size: 46,
    borderColor: SEAL,
    borderWidth: 1.5,
  });
  page.drawCircle({
    x: width - margin - 52,
    y: sealY,
    size: 38,
    borderColor: SEAL,
    borderWidth: 0.75,
  });
  page.drawText("NOTARY", {
    x: width - margin - 78,
    y: sealY + 6,
    size: 10,
    font: serifBold,
    color: SEAL,
  });
  page.drawText("ATTESTED", {
    x: width - margin - 84,
    y: sealY - 12,
    size: 9,
    font: serifBold,
    color: SEAL,
  });

  page.drawLine({
    start: { x: margin, y: margin + 46 },
    end: { x: margin + 190, y: margin + 46 },
    thickness: 0.75,
    color: rgb(0.7, 0.73, 0.78),
  });
  page.drawText(input.notaryName, { x: margin, y: margin + 30, size: 11, font: serifBold, color: INK });
  page.drawText("Registered notary", { x: margin, y: margin + 16, size: 8, font: serif, color: MUTED });

  const bytes = Buffer.from(await pdf.save());
  const checksum = crypto.createHash("sha256").update(bytes).digest("hex");
  const storageKey = `${input.requestId}/attestation-${input.reference}.pdf`;

  await storage.put(storageKey, bytes, "application/pdf");

  const [id] = await db("documents").insert({
    request_id: input.requestId,
    kind: "attestation",
    original_name: `${input.reference}-attestation.pdf`,
    mime_type: "application/pdf",
    size_bytes: bytes.length,
    storage_key: storageKey,
    checksum,
  });

  return db("documents").where({ id }).first();
}
