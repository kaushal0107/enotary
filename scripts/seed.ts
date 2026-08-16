import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "../server/db/index.js";

const services = [
  {
    slug: "affidavit",
    name: "Affidavit attestation",
    description:
      "General purpose affidavit sworn before a notary. Used for name changes, address proof, income declarations and lost document reports.",
    required_documents: JSON.stringify(["Draft affidavit", "Photo ID", "Address proof"]),
    fee_amount: 25000,
    turnaround_days: 1,
  },
  {
    slug: "agreement",
    name: "Agreement notarisation",
    description:
      "Rent agreements, sale agreements and partnership deeds notarised with signatures witnessed and recorded.",
    required_documents: JSON.stringify(["Draft agreement", "ID of all parties", "Property papers"]),
    fee_amount: 45000,
    turnaround_days: 2,
  },
  {
    slug: "power-of-attorney",
    name: "Power of attorney",
    description:
      "General or special power of attorney attested for property, banking or legal representation.",
    required_documents: JSON.stringify(["Draft POA", "Grantor ID", "Attorney ID", "Two witness IDs"]),
    fee_amount: 60000,
    turnaround_days: 3,
  },
  {
    slug: "document-copy",
    name: "True copy attestation",
    description:
      "Certified true copies of educational certificates, licences and government issued documents.",
    required_documents: JSON.stringify(["Original document", "Photocopy", "Photo ID"]),
    fee_amount: 15000,
    turnaround_days: 1,
  },
];

async function main() {
  await db("audit_log").del();
  await db("payments").del();
  await db("documents").del();
  await db("requests").del();
  await db("notary_services").del();
  await db("users").del();

  await db("notary_services").insert(services);

  const password = await bcrypt.hash("password123", 12);
  await db("users").insert([
    { email: "citizen@example.com", password_hash: password, full_name: "Meera Joshi", phone: "+91 98765 43210", role: "citizen" },
    { email: "notary@example.com", password_hash: password, full_name: "Adv. S. Ramanathan", phone: "+91 98765 11111", role: "notary" },
  ]);

  console.log(`seeded ${services.length} services and 2 users (password: password123)`);
  await db.destroy();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
