export type RequestStatus =
  | "draft"
  | "awaiting_payment"
  | "in_review"
  | "approved"
  | "rejected"
  | "cancelled";

export interface DemoUser {
  id: number;
  email: string;
  fullName: string;
  role: "citizen" | "notary";
  seeded?: boolean;
}

export interface DemoRequest {
  id: number;
  reference: string;
  user_id: number;
  status: RequestStatus;
  service_name: string;
  applicant_name: string;
  applicant_phone: string;
  applicant_email: string;
  purpose: string;
  fee_amount: number;
  decision_note: string | null;
  submitted_at: string | null;
  created_at: string;
  documents: Array<{
    id: number;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    kind: string;
    checksum: string;
  }>;
  payments: Array<{ id: number; order_id: string; status: string; amount: number }>;
  timeline: Array<{ id: number; action: string; note: string | null; created_at: string }>;
}

export interface DemoData {
  lastId: number;
  users: DemoUser[];
  services: typeof services;
  requests: DemoRequest[];
}

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

// Same catalogue as scripts/seed.ts.
const services = [
  {
    id: 1,
    slug: "affidavit",
    name: "Affidavit attestation",
    description:
      "General purpose affidavit sworn before a notary. Used for name changes, address proof, income declarations and lost document reports.",
    required_documents: ["Draft affidavit", "Photo ID", "Address proof"],
    fee_amount: 25000,
    turnaround_days: 1,
  },
  {
    id: 2,
    slug: "agreement",
    name: "Agreement notarisation",
    description:
      "Rent agreements, sale agreements and partnership deeds notarised with signatures witnessed and recorded.",
    required_documents: ["Draft agreement", "ID of all parties", "Property papers"],
    fee_amount: 45000,
    turnaround_days: 2,
  },
  {
    id: 3,
    slug: "power-of-attorney",
    name: "Power of attorney",
    description:
      "General or special power of attorney attested for property, banking or legal representation.",
    required_documents: ["Draft POA", "Grantor ID", "Attorney ID", "Two witness IDs"],
    fee_amount: 60000,
    turnaround_days: 3,
  },
  {
    id: 4,
    slug: "document-copy",
    name: "True copy attestation",
    description:
      "Certified true copies of educational certificates, licences and government issued documents.",
    required_documents: ["Original document", "Photocopy", "Photo ID"],
    fee_amount: 15000,
    turnaround_days: 1,
  },
];

/** One request already waiting in the queue, so the notary view has something to review. */
export function seed(): DemoData {
  return {
    lastId: 100,
    users: [
      { id: 1, email: "citizen@example.com", fullName: "Meera Joshi", role: "citizen", seeded: true },
      { id: 2, email: "notary@example.com", fullName: "Adv. S. Ramanathan", role: "notary", seeded: true },
    ],
    services: structuredClone(services),
    requests: [
      {
        id: 10,
        reference: "EN-DEMO-000001",
        user_id: 1,
        status: "in_review",
        service_name: "Affidavit attestation",
        applicant_name: "Meera Joshi",
        applicant_phone: "+91 98765 43210",
        applicant_email: "citizen@example.com",
        purpose: "Address proof affidavit for a new bank account.",
        fee_amount: 25000,
        decision_note: null,
        submitted_at: ago(1),
        created_at: ago(2),
        documents: [
          {
            id: 11,
            original_name: "draft-affidavit.pdf",
            mime_type: "application/pdf",
            size_bytes: 48_200,
            kind: "supporting",
            checksum: "0".repeat(64),
          },
        ],
        payments: [{ id: 12, order_id: "DEMO-10", status: "paid", amount: 25000 }],
        timeline: [
          { id: 13, action: "created", note: null, created_at: ago(2) },
          { id: 14, action: "submitted", note: null, created_at: ago(1) },
          { id: 15, action: "payment_received", note: null, created_at: ago(1) },
        ],
      },
    ],
  };
}
