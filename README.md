# BUK Clinic — Patient Registration, Medical Records & Consultation Management System

A web-based clinic management system for the **Bayero University Kano (BUK) Clinic**: patient registration,
medical records, visit and queue management, doctor consultation, laboratory, pharmacy, billing — and the
online appointments, video consultation and secure messaging the clinic already offered.

Project topic: *Design and Implementation of a Web-Based Patient Registration, Medical Records and
Consultation Management System for BUK Clinic.*

## What it does

**Patients (portal)**
- Self-registration with matric number, passport photo upload, (or registration at the records desk, which also covers staff and dependants)
- Book / reschedule / cancel appointments; in-person or online consultation
- **Telemedicine** — three consultation channels: video call, live chat auto-routed to a free online doctor (queue + switch-to-AI while waiting), and an AI health assistant (counselling only, doctor-reviewed). Full-page immersive chat window
- **My health record**: visits, vitals, lab results, prescriptions, certificates, follow-up dates — a printable summary
- **My bills**: invoice status and printable receipts; private one-to-one messaging with doctors

**Clinic staff (role-based dashboards)**
- **Records desk** — register patients (biodata, next of kin, allergies), photo + QR patient card, check-in &
  queue, billing & payments (invoices, receipts), follow-ups
- **Nursing station** — triage with vitals + BMI + abnormal-vital warnings, priority, nursing notes,
  immunisations, queue
- **Doctor** — patient queue, consultation (SOAP notes, ICD-10 diagnoses), prescriptions, lab requests,
  referrals, medical certificates, video consultation, live chat console (auto-routing + AI consult
  reviews with verdicts), full patient chart
- **Laboratory** — worklist, sample collection, result entry with flags, printable lab reports
- **Pharmacy** — dispensing with allergy warnings and stock deduction, formulary + stock ledger
- **Administrator** — users & roles (lockout, password reset), doctor schedules, price list, reports
  (visits, diagnoses, workload, revenue, wait times) with CSV export, audit log, clinic settings

**Waiting room** — public `/queue-board` display (queue numbers only, no names).

## Roles

`patient` · `records` (records officer) · `nurse` · `doctor` · `lab` (laboratory) · `pharmacist` · `admin`

Every API route checks the role server-side; patients can only read their own data; clinical notes never
reach the patient; every record access is written to the audit log.

## Stack

- **Next.js 16** (App Router) · React 19 · TypeScript (strict)
- **Tailwind CSS 4** + shadcn/ui + Lucide icons + Framer Motion + Recharts
- **Neon Postgres** via `@neondatabase/serverless` (HTTP driver) — embedded PGlite preview when
  `DATABASE_URL` is unset
- **JWT cookie auth** (`jose`, httpOnly) + bcryptjs hashing; login lockout after 5 failures
- **Jitsi** video consultation (JaaS tokens when configured; public meet.jit.si otherwise)
- **Google Gemini** API (free tier) for the telemedicine AI health assistant (`GEMINI_API_KEY`), with
  **Groq** (free, OpenAI-compatible) as an automatic fallback when Gemini is unavailable or out of quota
  (`GROQ_API_KEY`); runs without any key — patients get a clear "not configured" notice)
- Versioned, idempotent migrations run automatically on first query (`src/lib/migrations.mjs`)

## Run locally (embedded demo database — no setup)

```bash
npm install
npm run dev        # http://localhost:3000
```

Without `DATABASE_URL` the app boots an in-repo Postgres (PGlite) pre-seeded with demo data.
Every page and workflow works out of the box.

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@buk.edu.ng` | `Admin123!` |
| Doctor | `dr.bello@buk.edu.ng` | `Doctor123!` |
| Records officer | `records@buk.edu.ng` | `Staff123!` |
| Nurse | `nurse@buk.edu.ng` | `Staff123!` |
| Laboratory | `lab@buk.edu.ng` | `Staff123!` |
| Pharmacist | `pharmacy@buk.edu.ng` | `Staff123!` |
| Patient | `musa.ibrahim@student.buk.edu.ng` | `Student123!` |

Seeded service prices and clinic settings are **placeholders** — set the real tariff in
Billing → Price list and the clinic details in Clinic settings.

## Production (Neon + Vercel)

1. Create a project on [neon.tech](https://neon.tech) and copy the pooled connection string.
2. `cp .env.example .env.local` and fill `DATABASE_URL` and `JWT_SECRET` (`openssl rand -base64 32`).
3. `npm run migrate` once (or paste `scripts/neon-setup.sql` into the Neon SQL editor).
4. Bringing your local data across: `npm run db:sync` (see the next section).
5. Push to GitHub, import into Vercel, set `DATABASE_URL` and `JWT_SECRET`, deploy.
6. Optional Jitsi: `JAAS_APP_ID`, `JAAS_KID`, `JAAS_PRIVATE_KEY` (see `.env.example`).

Before going live: change the admin password, use a strong `JWT_SECRET`, and consider rate limiting
on the login route.

### Bringing Neon up to date (new tables, columns, rows)

**Schema (tables and columns) is automatic.** The app applies the versioned migrations in
`src/lib/migrations.mjs` on the first query of every server instance, so a deployed build upgrades
its own Neon database on boot; `npm run migrate` runs the same migrations on demand (and creates
the admin account). No manual SQL is ever needed for new tables or columns.

**Rows (data) use the sync tool.** `scripts/sync-neon.mjs` copies every row from the local embedded
database (`db/pglite-data`) into Neon. Stop the dev server first (`pkill -f "next dev"` — PGlite
allows a single process), then:

```bash
npm run db:sync -- --dry-run          # plan + per-table row counts, writes nothing
npm run db:sync                       # merge by primary key (default — safe for a live DB)
npm run db:sync -- --mode=replace     # exact mirror: truncates Neon first, then copies
npm run db:sync -- --verify           # per-table row-count comparison after the run
```

The tool applies migrations on both ends first, copies in foreign-key order, fixes every sequence
(including the `BUKC-<year>-<no>` patient numbers) so new records never collide, and streams rows
in parameter-sized batches that respect the Neon HTTP request limit. It can also rehearse the whole
run without a cloud: `node scripts/sync-neon.mjs --pglite-target=/tmp/rehearsal`.

## Visit workflow

`registered` (check-in) → `triage` (nurse vitals) → `waiting_doctor` → `in_consultation` →
optional `awaiting_lab` → optional `awaiting_pharmacy` → `completed` (or `cancelled`).
Booked appointments feed the same flow at check-in.

## Telemedicine (`/consult`, from the patient or doctor dashboard)

Three ways to consult online:

1. **Video consultation** — the existing booked-appointment flow with a Jitsi call (`/dashboard/call/[id]`).
2. **Chat with a doctor** — the patient starts a chat that is automatically routed to a free doctor who is
   online (dashboard heartbeat + `user_presence` table). If nobody is online the patient queues for the next
   available doctor and can switch to the AI assistant while waiting; doctors see the waiting queue and their
   active conversations in a live-chat console with an online/away toggle.
3. **AI health assistant** — a Gemini-powered chatbot with automatic Groq fallback (`GEMINI_API_KEY` / `GEMINI_MODEL` /
   `GEMINI_BASE_URL` default `gemini-3.8-flash`; `GROQ_API_KEY` / `GROQ_MODEL` / `GROQ_BASE_URL` default
   `openai/gpt-oss-120b` on `https://api.groq.com/openai/v1` — Groq retired `llama-3.3-70b-versatile` for the
   free tier on 2026-08-16). If Gemini is unconfigured, busy or out of quota, the reply is served by Groq
   instead — the patient just sees the answer. If BOTH fail, the system pill names each provider's short
   reason (e.g. "Gemini 503 — high demand · Groq fallback not configured (GROQ_API_KEY missing)"). It is
   COUNSELLING ONLY: the system prompt
   forbids diagnoses and prescriptions, always includes red-flag guidance, and ends consults with a SUMMARY.
   A doctor must then review each AI consultation (approve self-care, or ask the patient to come in) — that
   review is the gate before any of its advice becomes clinic-usable. Without an API key the UI shows a clear
   "not configured" notice instead of AI replies.

The chat is a fully immersed window (`/consult/chat?session=<id>`): own top bar, full viewport height,
3-second polling for new messages and status changes, patient photo avatars, waiting-room banner, and a
doctor review bar on AI sessions. Schema: `chat_sessions`, `chat_messages`, `user_presence` (migration 011).

## Project layout

```
src/app/            landing, /login, /register, /dashboard, /queue-board + REST API routes
src/components/     site · dashboard (shell + role dashboards) · patients · visits · consultation
                    chart · lab · pharmacy · billing · admin · ui (shadcn)
src/lib/            db (Neon + PGlite) · auth (JWT + role guard) · migrations.mjs · domain modules
docs/               SYSTEM_DESIGN.md · TODO.md · HANDOVER.md · USER_MANUAL.md · DIAGRAMS.md
scripts/            migrate.mjs · sync-neon.mjs (data → Neon) · neon-setup.sql · fetch-buk-assets.mjs · e2e.sh (API regression)
```

## Verification

`bash scripts/e2e.sh` (with `npx next start` running) is a 49-check API regression on a fresh
database: every role login, the full visit workflow (check-in → triage → consultation → lab →
pharmacy → billing), reports, audit, and patient-privacy checks. `npx tsc --noEmit` and
`npx eslint <changed files>` should stay clean.

## Documentation

- `docs/SYSTEM_DESIGN.md` — modules, roles, workflow, data model
- `docs/USER_MANUAL.md` — how to use every screen, role by role
- `docs/DIAGRAMS.md` — ER diagram, use-case and workflow diagrams (Mermaid)
- `docs/TODO.md` — build roadmap and progress
- `docs/HANDOVER.md` — handover prompt for continuing development
