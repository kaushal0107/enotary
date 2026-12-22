/**
 * Reference catalogue of notarisation services. Fees are stored in paise.
 * Shared by the seed script and the integration tests so both work from
 * the same rows.
 */
export const serviceCatalogue = [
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
