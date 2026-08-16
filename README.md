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

It also asserts the audit trail reads `created → submitted → payment_received → approved`.

## Deploying

Built for Vercel: the Vite app is static and `api/index.ts` exports the Express app as a
serverless handler, with `vercel.json` rewriting `/api/*` to it. The Knex pool is capped
low for serverless and the client is cached on `globalThis` so warm invocations reuse it.

Two things to change for a real deployment:

- **File storage.** Uploads currently go to local disk, which is fine for development but
  not for serverless, where the filesystem is ephemeral. `server/services/documents.ts`
  isolates read and write behind two functions; swapping them for S3 or Vercel Blob is a
  contained change.
- **Managed MySQL.** PlanetScale or Aiven, with `DATABASE_SSL=true`.

## Known gaps

- The approved output is a status and a note, not a generated stamped PDF. Producing the
  attested document is the obvious next piece.
- No slot booking for video verification, which some notarisation types legally require.
- Notaries are seeded rather than onboarded and verified against a bar registry.
