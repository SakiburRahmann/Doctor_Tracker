# Doctor Tracker — Backend API

> Secure REST API for the Doctor Tracker admin portal: JWT authentication, doctor & patient management with search / filter / pagination, and server-side analytics aggregations — built with **Node.js, Express and MongoDB (Mongoose)**.

This is the standalone backend half of a two-repo project. The frontend lives in its own repository ([`doctor-tracker-frontend`](../frontend)) and consumes this API over REST.

---

## Table of Contents

1. [Description](#description)
2. [Features](#features)
3. [Tech Stack](#tech-stack)
4. [Setup Guide](#setup-guide)
5. [System Architecture](#system-architecture)
6. [API Reference](#api-reference)
7. [Technical Decisions](#technical-decisions)
8. [Query Performance & Indexing](#query-performance--indexing)
9. [Project Structure](#project-structure)
10. [Deployment](#deployment)

---

## Description

Doctor Tracker's backend is a focused Express service that exposes a small, well-validated REST surface: one login endpoint, CRUD + query endpoints for doctors and patients, and three aggregation endpoints that power the admin dashboard's charts. Every data-heavy operation (searching, filtering, pagination, counting, analytics) is executed inside MongoDB rather than in Node, so the API stays fast as collections grow. Authentication is a single admin account issued as a JWT; every route below `/api/auth/login` is guarded by middleware, and the login endpoint itself is rate-limited against brute-force attempts.

## Features

- **Authentication** — bcrypt-hashed credentials, JWT bearer tokens, rate-limited login, `GET /api/auth/me` session check.
- **Doctor management** — create / list / search / filter (specialization, hospital, status, date-range) / paginate / update / delete with cascade patient removal; per-doctor patient sub-list.
- **Patient management** — create / list / search / filter (condition, status, assigned doctor, date-range) / paginate / update / delete, with populated doctor references.
- **Analytics** — totals, patients-per-doctor (top N), specialization distribution, per-day registration trends, condition distribution — all via MongoDB aggregation pipelines.
- **Hardening** — Helmet security headers, CORS allow-list, 100 KB body cap, compression, centralized error handler that maps Mongoose errors to clean 400/409 responses, graceful shutdown.
- **Seed script** — deterministic demo dataset (1 admin, 24 doctors, ~175 patients) with credentials configurable through env vars.

## Tech Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime | Node.js ≥ 18 | LTS, matches Render/Vercel runtimes |
| Framework | Express 4 | Minimal, explicit middleware pipeline |
| Database | MongoDB + Mongoose 8 | Spec requirement; schemas give declarative validation + index management |
| Auth | jsonwebtoken + bcryptjs | Stateless sessions; hashes never leave the server |
| Validation | express-validator | Route-level input whitelist before anything touches Mongo |
| Security | helmet, cors, express-rate-limit, compression | Standard production hardening |

## Setup Guide

### Prerequisites

- Node.js ≥ 18.17
- MongoDB — either a local `mongod` or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster

### Steps

```bash
# 1. Clone and install
git clone <your-backend-repo-url> doctor-tracker-backend
cd doctor-tracker-backend
npm install

# 2. Configure environment
cp .env.example .env
#    edit .env:
#    - MONGODB_URI   -> your local or Atlas connection string
#    - JWT_SECRET    -> generate one:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 3. Seed demo data (admin + 24 doctors + ~175 patients)
npm run seed

# 4. Start the dev server
npm run dev        # http://localhost:5000

# 5. Verify
curl http://localhost:5000/api/health
# -> {"success":true,"message":"Doctor Tracker API is healthy.", ...}
```

Default seeded credentials (override with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`):

```
email:    admin@doctortracker.com
password: Admin@123
```

### Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | yes | HTTP port (local; Vercel injects its own at runtime) |
| `MONGODB_URI` | yes | Mongo connection string (local or Atlas) |
| `JWT_SECRET` | yes | ≥ 32 chars; signing key for tokens |
| `JWT_EXPIRES_IN` | yes | Token lifetime, e.g. `1d` |
| `CORS_ORIGIN` | yes | Comma-separated list of allowed frontend origins |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | no | Override the seeded admin account |

## System Architecture

```
┌────────────────────────┐        REST (JSON over HTTPS)        ┌──────────────────────────┐
│  Next.js Frontend      │  ──────────────────────────────────► │  Express API (this repo) │
│  (separate repo)       │   HttpOnly cookie / Bearer JWT       │                          │
│                        │                                       │  middleware chain:       │
│  • AuthProvider        │                                       │  cors → helmet →        │
│  • useApi data hooks   │                                       │  compression → json →   │
│  • Recharts dashboard  │                                       │  routes → errorHandler  │
└────────────────────────┘                                       │            │             │
                                                                 │            ▼             │
                                                                 │  Mongoose ODM            │
                                                                 └────────────┬─────────────┘
                                                                              │
                                                              ┌───────────────▼──────────────┐
                                                              │  MongoDB (Atlas / local)     │
                                                              │  admins · doctors · patients │
                                                              │  indexed for search/filter   │
                                                              └──────────────────────────────┘
```

Request lifecycle for a typical list call:

1. The frontend calls `GET /api/doctors?search=cardio&page=2&limit=10` with the stored JWT.
2. `auth.protect` verifies the JWT and loads the admin (a single indexed `findById`).
3. The route builds a **whitelisted** filter object from the query (never raw `req.query`), clamps pagination, and runs `countDocuments` + `find().skip().limit().lean()` **in parallel**.
4. Mongo answers using the compound/text indexes described below.
5. The response is wrapped in the standard envelope `{ success, data, meta }`; any thrown error funnels into the central error handler and comes back as a structured `{ success: false, message, fieldErrors? }`.

Data model:

```
Admin   (email unique, passwordHash, role)
Doctor  (name, specialization, hospital, phone, email unique, consultationFee, status)
Patient (name, age, gender, condition, doctor → Doctor._id, phone, email, status, admittedAt, notes)
```

A patient references exactly one doctor (1:N), so "patients of doctor X" is one indexed query and deleting a doctor cascades via `Patient.deleteMany({ doctor })`.

## API Reference

Base URL: `/api` — all endpoints except `login` and `logout` require a session: the HttpOnly `dt_session` cookie that `login` sets (what the web app uses), or `Authorization: Bearer <token>` (the same JWT, returned in the login response, for curl and Postman).

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/login` | Issue JWT (rate-limited, 20 / 15 min / IP) |
| GET | `/api/auth/me` | Current admin profile |
| GET | `/api/doctors` | List — `search, specialization, hospital, status, createdFrom, createdTo, sort, page, limit` |
| GET | `/api/doctors/meta` | Distinct specializations + hospitals for filter dropdowns |
| GET | `/api/doctors/:id` | Single doctor |
| POST | `/api/doctors` | Create (validated body) |
| PUT | `/api/doctors/:id` | Update |
| DELETE | `/api/doctors/:id` | Delete + cascade patients |
| GET | `/api/doctors/:id/patients` | Paginated patients of one doctor (`search`, `condition`, `status`) |
| GET | `/api/patients` | List — `search, condition, status, doctor, createdFrom, createdTo, sort, page, limit` |
| GET | `/api/patients/meta` | Conditions, statuses, doctor options |
| GET | `/api/patients/:id` | Single patient (populated doctor) |
| POST | `/api/patients` | Create |
| PUT | `/api/patients/:id` | Edit |
| DELETE | `/api/patients/:id` | Delete |
| GET | `/api/analytics/overview` | Totals, bySpecialization, patientsPerDoctor (top 10) |
| GET | `/api/analytics/daily?days=14` | Continuous per-day registration series |
| GET | `/api/analytics/conditions` | Condition distribution |
| GET | `/api/health` | Liveness probe (no auth) |

List responses always include pagination metadata:

```json
{
  "success": true,
  "data": [ /* page of documents */ ],
  "meta": { "page": 2, "limit": 10, "total": 24, "totalPages": 3 }
}
```

## Technical Decisions

### Decision 1 — Two-query pagination instead of `$facet` (and why the count is separate)

The dashboard and both list pages need `total` for every page (page count, "showing 1–10 of 175"). MongoDB offers two ways to get documents + count in one round trip: `$facet` in an aggregation, or two plain operations.

I chose **`Promise.all([countDocuments(filter), find(filter).skip().limit().lean()])`**. Reasons:

- **Count accuracy across `$facet`:** `$facet` has a 100 MB per-stage memory limit and its count branch executes on the same pipeline as the data branch; with a `$match` up front both branches re-scan the same input, so you pay the filter cost twice inside one command.
- **Index utilization:** a plain `find` with `.sort().skip().limit()` is covered end-to-end by the compound indexes (see below); the planner can walk the index, skip 10 entries and stop — it never materializes the full result set. `$facet` stages are harder for the planner to reason about and typically fall back to a collection scan + in-memory merge.
- **Failure isolation:** the count and the page stay independent promises; a slow count can't force the documents query to hold a cursor open.

The trade-off is one extra round trip per page load (a ~1 ms indexed `countDocuments`), which is negligible next to the safety and planner-friendliness it buys.

### Decision 2 — HttpOnly cookie session, reached through the frontend's own origin

The task asks for a *separate* standalone API and a *separate* frontend deployment, which suggests a token in an `Authorization` header kept in `localStorage`. That works, but any script injection can read `localStorage`, so the credential was one XSS bug away from theft. The session is now an **HttpOnly cookie**, which JavaScript cannot read at all.

- **The browser only ever talks to the frontend's origin.** A Next rewrite proxies `/api/*` to this server, so the cookie is first-party: no `SameSite=None`, no credentialed cross-origin fetches, no CORS preflight on every call.
- **`SameSite=Lax; HttpOnly`, and `Secure` in production.** Lax keeps the cookie off cross-site POST/PUT/DELETE (the CSRF vectors) while a normal link into the app still arrives signed in. A double-submit CSRF token would harden this further and is not implemented.
- **Still stateless.** The cookie carries the same signed JWT, so any warm serverless instance validates it locally; there is no session store and no extra network hop.
- **Bearer tokens keep working** for curl, Postman and the test suite, so the API stays usable without a browser. `protect` accepts either, verified identically.
- **Sign-out is real.** `POST /api/auth/logout` clears the cookies (it is deliberately unauthenticated so a stale session can still end itself), and any 401 makes the client do the same.
- **The Next middleware is a UX gate, not the authority.** It redirects anonymous visitors before any page is sent, but it can only check that the cookie is present and unexpired; the signing secret lives here. A forged cookie gets an empty page shell, and every data request is rejected with a 401 by this server.

A second, non-secret `dt_profile` cookie carries display claims (name, email, role) so the UI can render the user without a round trip. It is never used for authorization.

## Query Performance & Indexing

All indexes are declared in the Mongoose schemas (created automatically at boot):

```js
// Doctor
doctors.createIndexes:
  { name: 'text', specialization: 'text', hospital: 'text' }   // search box
  { specialization: 1, createdAt: -1 }                          // filter + newest-first
  { hospital: 1,       createdAt: -1 }
  { status: 1,         createdAt: -1 }
  { createdAt: -1 }                                             // default listing
  { email: 1 }  (unique)

// Patient
  { name: 'text', condition: 'text', notes: 'text' }
  { doctor: 1,     createdAt: -1 }                              // per-doctor list
  { condition: 1,  createdAt: -1 }
  { status: 1,     createdAt: -1 }
  { createdAt: -1 }
```

Additional query-level optimizations:

- **`lean()`** on every read path — skips hydrating full Mongoose documents (≈ 2–5× less allocation per row).
- **Server-clamped pagination** — `limit` is capped at 100 and `skip` is derived from `page`, so a client can never request an unbounded cursor.
- **Search inputs are regex-escaped** and anchored `i` — no ReDoS or pattern-injection from the search box.
- **Aggregations stay in Mongo** — the dashboard's `patientsPerDoctor` uses `$lookup + $size`, not N+1 counts; `daily` groups by `$dateToString` and the *server* fills the date gaps so the client renders a continuous series with zero post-processing.
- **Filter dropdowns via `distinct()`** — one tiny covered query per dropdown instead of shipping the collection to the client.

## Project Structure

```
backend/
├── src/
│   ├── config/
│   │   ├── db.js                 # mongoose connection + graceful close
│   │   └── env.js                # fail-fast env validation
│   ├── middleware/
│   │   ├── auth.js               # JWT guard (protect)
│   │   ├── asyncHandler.js       # try/catch wrapper for async routes
│   │   └── errorHandler.js       # central error mapper (400/401/404/409/500)
│   ├── models/
│   │   ├── Admin.js              # bcrypt passwordHash, toJSON strips hash
│   │   ├── Doctor.js             # schema + index declarations
│   │   └── Patient.js            # schema + index declarations
│   ├── routes/
│   │   ├── auth.routes.js        # login (rate-limited), me
│   │   ├── doctor.routes.js      # CRUD + query + nested patients
│   │   ├── patient.routes.js     # CRUD + query
│   │   └── analytics.routes.js   # overview / daily / conditions
│   ├── utils/
│   │   ├── pagination.js         # page/limit parsing + clamping
│   │   └── sendResponse.js       # { success, data, meta } envelope
│   ├── app.js                    # express assembly (helmet, cors, routes)
│   ├── server.js                 # listener + graceful shutdown
│   └── seed.js                   # deterministic demo data
├── scripts/
│   └── verify-backend.js         # 37-check API smoke suite (in-memory Mongo)
├── .env.example
└── package.json
```

## Deployment

### Vercel (Free Tier)

The repo is deployed as a single Vercel project using the [zero-configuration Express pattern](https://vercel.com/guides/using-express-with-vercel): `index.js` at the repo root exports the Express app, and Vercel bundles the whole backend into one serverless function. Express's router matches the original request path, so `/api/*` routes work unchanged.

1. Push the `Doctor_Tracker` repo to GitHub.
2. Vercel → **Add New → Project** → import the repo → **Root Directory: `backend/`** (Vercel detects Express automatically; no build command or output directory needed).
3. Environment variables:

   | Key | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | Atlas SRV string (free M0 cluster) — see *Database* below |
   | `JWT_SECRET` | any random string ≥ 32 chars (e.g. `openssl rand -hex 32`) |
   | `JWT_EXPIRES_IN` | `1d` |
   | `PORT` | `5000` (satisfies env validation; Vercel injects its own port at runtime) |
   | `CORS_ORIGIN` | your frontend URL, e.g. `https://doctor-tracker.vercel.app` |

4. Deploy → the API is served at `https://<your-project>.vercel.app/api/*`.
5. **Seed once**: `cd backend && MONGODB_URI=<atlas-uri> npm run seed` from your machine.
6. Health check: `https://<your-project>.vercel.app/api/health`.

### Database

The API needs a MongoDB reachable from Vercel's serverless functions. **MongoDB Atlas** is the standard choice (free M0 tier, same ecosystem):

1. Create a free M0 cluster at <https://cloud.mongodb.com>.
2. Database Access → add a user (username + password) — this is the DB credential.
3. Network Access → allow `0.0.0.0/0` (Vercel functions have dynamic IPs; the connection is still authenticated).
4. Connect → Drivers → copy the SRV string:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/doctor-tracker?retryWrites=true&w=majority`
5. Put that string in `MONGODB_URI` (Vercel env var) and run `npm run seed` once.

Alternatives: any MongoDB-compatible cloud database (MongoDB Atlas, Railway, Koyeb, fly.io with a Mongo image, or a self-hosted VM with a public IP). A local `mongod` only works for local development — serverless functions cannot reach your machine.

### Render (alternative)

Render → **New → Web Service** → the same environment variables; start command `npm start`; health check path `/api/health`. Free-tier note: Render sleeps the service after 15 idle minutes (≈30 s cold start on the first request); the frontend surfaces a friendly "Cannot reach the API" message while it wakes.

---

### Verification

```bash
npm test
# boots a single-node in-memory replica set, seeds it, runs every check, exits 0 on success
```

The suite is wired into CI on every push. It exercises auth (401s, bad credentials, login), every doctor/patient query combination (search by name/specialization/hospital/email, each filter, date ranges, pagination edges, sort), CRUD, the per-doctor stats aggregation (asserted against the doctor's own patient list), the query-operator injection guards, the transactional cascade delete (no orphan patients), all analytics endpoints, and the error paths (duplicate email → 409, invalid payload → 400 with field errors, malformed ObjectId → 400 with field errors, unknown id → 404).
