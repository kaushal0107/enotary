# eNotary

An online notary portal. A citizen picks a service, uploads the documents, pays the
statutory fee and tracks the request by reference number; a registered notary reviews the
submission and approves or rejects it with a reason. The point is to remove the day lost
queuing at a court for a signature.

**Stack:** React · Vite · TypeScript · Tailwind CSS · Express · Node · Knex · MySQL · Paytm

---

## Model

Six tables, all in MySQL.

| Table | Holds |
| --- | --- |
| `users` | Citizens and notaries, separated by a `role` column |
| `notary_services` | The catalogue — fee, turnaround, required documents |
| `requests` | One notarisation, carrying the status and the applicant details |
| `documents` | Uploaded files: name, mime type, size, storage key, SHA-256 checksum |
| `payments` | Paytm order, transaction id, amount, status, raw response |
| `audit_log` | Append-only record of who did what to a request, and when |

Everything a request has done to it is written to `audit_log`, so the history panel a
citizen sees and the trail a notary would need in a dispute are the same rows.

## Request lifecycle

```
draft ──submit──> awaiting_payment ──payment captured──> in_review ──> approved
  │                      │                                         └─> rejected
  └───cancel─────────────┘
```

Transitions are declared as a table and checked before every write, so:

- a request cannot be submitted with no documents attached
- documents cannot be added after submission
- a notary cannot approve something that has not been paid for
- an approved request cannot be approved again

## Payments

Paytm's checksum scheme is implemented directly in `server/services/paytm.ts`: parameters
sorted and joined, salted, SHA-256 hashed, then AES-128-CBC encrypted with the merchant
key. Verification decrypts, recovers the salt, recomputes and compares with
`crypto.timingSafeEqual`.

The callback is the source of truth for capture. A callback that fails checksum
verification is rejected with 401 and the request stays unpaid; a repeated callback for an
order already marked paid is reported as `already_recorded` rather than reprocessed.

Without `PAYTM_MID` and `PAYTM_MERCHANT_KEY` the app records a signed test transaction
instead of redirecting, so the whole flow works locally with no merchant account.

## Security notes

- Passwords hashed with bcrypt at cost 12. Login compares against a dummy hash when the
  email is unknown, so response timing does not reveal whether an account exists.
- JWT in the `Authorization` header, verified per request; the role comes from the signed
  token, never from the client body.
- Uploads restricted to PDF, JPEG and PNG with a size cap, filenames sanitised, and a
  SHA-256 checksum per file that also blocks attaching the same document twice.
- Document downloads check ownership: a citizen can only read files on their own request.

## Running it

```bash
npm install
cp .env.example .env
npm run db:up      # mysql in docker
npm run migrate
npm run seed
npm run dev        # api on :4100, web on :5174
```

Seeded logins, password `password123`:

| Email | Role |
| --- | --- |
| `citizen@example.com` | Citizen |
| `notary@example.com` | Notary |

```bash
npm test         # api suite against real mysql
npm run typecheck
npm run build
```

## Tests

The suite drives the real API against a real MySQL instance rather than mocks, because
most of what matters is state transitions and access control. It covers the happy path
from draft to approved, and the attempts that should fail:

- registering an email that already exists
- logging in with a wrong password, registering with a short one
- a citizen reading someone else's request
- a citizen reaching the notary queue or approving their own request
- submitting with no documents attached
- attaching a document after submission
- attaching the same file twice
- approving before payment
- a forged payment checksum
- a replayed payment callback
- rejecting without a written reason
- approving an already approved request
- another citizen downloading the attestation certificate

It also asserts the audit trail reads `created → submitted → payment_received → approved`.

## Deploying

Built for Vercel: the Vite app is static and `api/index.ts` exports the Express app as a
serverless handler, with `vercel.json` rewriting `/api/*` to it. The Knex pool is capped
low for serverless and the client is cached on `globalThis` so warm invocations reuse it.

For a real deployment set `S3_BUCKET` and friends so uploads do not land on the ephemeral
serverless filesystem, and point `DATABASE_*` at managed MySQL (PlanetScale or Aiven) with
`DATABASE_SSL=true`.

## The attestation certificate

Approving a request generates a PDF certificate with `pdf-lib` and files it against the
request as a document of kind `attestation`, so it appears in the citizen's document list
and downloads through the same ownership-checked route as everything else.

The certificate lists **the SHA-256 of every attested document**. That is the part that
matters: the checksum fixes the exact file that was reviewed, so a document that does not
hash to the same value is provably not the one that was attested. Without it a
"notarised" PDF asserts nothing about which file the notary actually saw.

## Storage

`server/lib/storage.ts` picks a driver at import time — local disk by default, S3
compatible when `S3_BUCKET` is set. The AWS SDK is imported dynamically so it is only a
dependency when actually used, which keeps the local install small and the serverless
bundle honest.

```bash
S3_BUCKET=enotary-documents
S3_REGION=ap-south-1
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_ENDPOINT=            # set for R2, MinIO or another S3 compatible host
```

## Known gaps

- No slot booking for video verification, which some notarisation types legally require.
- Notaries are seeded rather than onboarded and verified against a bar registry.
- The certificate is not digitally signed with a PKI certificate; a production deployment
  would sign the PDF so tampering is detectable without consulting this system.
