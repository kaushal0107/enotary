# eNotary

[![CI](https://github.com/kaushal0107/enotary/actions/workflows/ci.yml/badge.svg)](https://github.com/kaushal0107/enotary/actions/workflows/ci.yml)

An online notary portal. A citizen picks a service, uploads the documents, pays the
statutory fee and tracks the request by reference number; a registered notary reviews the
submission and approves or rejects it with a reason. The point is to remove the day lost
queuing at a court for a signature.

**[Live demo](https://kaushal0107.github.io/enotary/)**: sign in as `citizen@example.com` or
`notary@example.com` with `password123`.

The hosted demo runs entirely in the browser. It uses the same UI, validation schemas and
lifecycle rules, with sample data in `localStorage` and simulated payments in place of MySQL
and Paytm (see [`src/demo`](src/demo)). To try the real API, run it locally as described below.

## Features

- Service catalogue with fee, turnaround and required documents per service
- Document upload (PDF, JPEG, PNG) with a SHA-256 checksum per file
- Paytm checkout with server-side checksum verification, plus a mock mode for local use
- Notary review queue with approve, or reject with a written reason
- PDF attestation certificate that lists the checksum of every attested document
- Append-only audit trail behind the request history
- Local disk or S3-compatible document storage

## Stack

- **Web:** React 19, React Router, Vite 8, TypeScript, Tailwind CSS 4
- **API:** Express 5, TypeScript, Zod, JWT, bcrypt, pdf-lib
- **Data:** MySQL 8 via Knex migrations
- **Tooling:** Vitest, oxlint, GitHub Actions; Vercel configuration included

## Getting started

Needs Node 24 (the version CI uses) and Docker for the local MySQL container.

```bash
npm install
cp .env.example .env
npm run db:up      # mysql 8 in docker on port 3307
npm run migrate
npm run seed       # services plus two demo accounts
npm run dev        # api on :4100, web on :5174
```

Seeded logins, password `password123`:

| Email | Role |
| --- | --- |
| `citizen@example.com` | Citizen |
| `notary@example.com` | Notary |

`npm run seed` clears every table before inserting, so do not run it against data you
want to keep.

## Testing

```bash
npm test           # api suite against the mysql from npm run db:up
npm run lint
npm run typecheck
npm run build
```

The suite drives the real API against a real MySQL instance rather than mocks, because
most of what matters is state transitions and access control. It needs a migrated
database but not the seed: the setup upserts the service catalogue and creates its own
test accounts. It covers the happy path from draft to approved, and the attempts that
should fail:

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

It also asserts the audit trail reads
`created → submitted → payment_received → approved → attestation_issued`.

### CI

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests. It starts a
MySQL 8 service container, then runs lint, typecheck, migrations, the test suite and the
production build.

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
instead of redirecting, so the whole flow works locally with no merchant account. In that
mode the browser asks `POST /api/payments/mock/complete`, and the server signs the
simulated callback and runs it through the same verified callback handler. The mock
provider is only available outside production and only with `ALLOW_DEV_SECRETS=true`
(set in `.env.example`).

## Security notes

- Passwords hashed with bcrypt at cost 12. Login compares against a dummy hash when the
  email is unknown, so response timing does not reveal whether an account exists.
- JWT in the `Authorization` header, verified per request; the role comes from the signed
  token, never from the client body.
- Signing secrets fail closed (`server/lib/secrets.ts`). With `NODE_ENV=production` the
  API refuses to start unless `JWT_SECRET`, `PAYTM_MID` and `PAYTM_MERCHANT_KEY` are set to
  real values; built-in development secrets need an explicit `ALLOW_DEV_SECRETS=true`
  and are rejected in production.
- Uploads restricted to PDF, JPEG and PNG with a size cap, filenames sanitised, and a
  SHA-256 checksum per file that also blocks attaching the same document twice.
- Document downloads check ownership: a citizen can only read files on their own request.

## Deploying

Built for Vercel: the Vite app is static and `api/index.ts` exports the Express app as a
serverless handler, with `vercel.json` rewriting `/api/*` to it. The Knex pool is capped
low for serverless and the client is cached on `globalThis` so warm invocations reuse it.

The repository carries the Vercel configuration; link a project with `vercel link` or the
Vercel dashboard. Set these environment variables on the project. With
`NODE_ENV=production`, which Vercel sets, the API refuses to start without them:

| Variable | Value |
| --- | --- |
| `JWT_SECRET` | A long random string, e.g. `openssl rand -hex 32`; the `.env.example` placeholder is rejected |
| `PAYTM_MID` | Paytm merchant id |
| `PAYTM_MERCHANT_KEY` | Paytm merchant key |

For a demo deployment, use Paytm's staging (test) credentials: the checkout posts to
Paytm's staging gateway and `PAYTM_WEBSITE` defaults to `WEBSTAGING`.

> **Warning:** `ALLOW_DEV_SECRETS=true` is for local development only. It turns on the
> mock payment provider, which marks a request paid with no money involved, and the
> publicly known development JWT secret when `JWT_SECRET` is unset. Production refuses
> it, so it cannot make a Vercel demo run without Paytm credentials. Never set it on a
> deployment other people can reach.

For a real deployment also set `S3_BUCKET` and friends so uploads do not land on the
ephemeral serverless filesystem, and point `DATABASE_*` at managed MySQL (PlanetScale or
Aiven) with `DATABASE_SSL=true`.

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

## License

[MIT](LICENSE)
