# HANDOVER PROMPT (paste this whole file into another LLM agent)

You are continuing work on **Al-Ahotanee/BUKCLINIC**: a web-based Patient Registration, Medical Records and
Consultation Management System for the Bayero University Kano (BUK) Clinic.
Stack: Next.js 16 App Router, React 19, TypeScript, Tailwind 4, shadcn/ui, Neon Postgres (embedded PGlite when
`DATABASE_URL` is unset), JWT cookie auth (jose), Jitsi video (JaaS tokens in `src/lib/jitsi.ts`).

## How to work
1. Read `docs/SYSTEM_DESIGN.md` (modules, roles, workflow, data model) and `docs/TODO.md`.
2. Do the first unchecked batch in TODO.md. After each batch: run `npx tsc --noEmit` and `npx eslint <changed files>`,
   tick the TODO items, add notes below, commit and push to `main`. Push small batches so partial work is never lost.
3. Never commit secrets. The owner supplies a GitHub token when needed; use it only in the push command.
4. Brand: BUK Turquoise Blue (#0E8FAE), crest and campus photos in `public/brand/`, constants in `src/lib/brand.ts`.
5. Local test: `mkdir -p db && DATABASE_URL= npx next dev` uses the embedded database with demo data
   (logins are listed in `src/lib/demo-seed.ts`). `next build` needs internet for Google Fonts.

## Conventions
- Database access only through `query()` in `src/lib/db.ts`. Schema changes go in `src/lib/schema.ts` as a NEW migration
  (never edit an applied one). Migrations run automatically; they must be idempotent.
- Every API route calls `requireRole(...)` first; patients may only read their own data; private doctor notes never go to patients.
- Types shared by client and server live in `src/lib/*-types.ts` (no server imports).
- Print layouts use the `.rx-print-area` pattern in `globals.css` (white sheet, `window.print()`).
- Use `type X = {...}` not `interface` for row types passed to `query<T>()` (index-signature constraint).

## Known facts
- The app was originally appointment-only with roles student/doctor/admin; the redesign (Dec 2026) turns it into a full
  clinic record system. Roles after migration: patient, records, nurse, doctor, lab, pharmacist, admin. Demo logins: see src/app/login/page.tsx (staff password Staff123!).
- Owner's earlier requests are all done: BUK branding, Jitsi video/chat, consultation records, formal prescription form.

## Status log (newest last; add a line per batch)
- R0: audit and planning docs written.
- R1 (done): migrations framework (src/lib/migrations.mjs, auto-run in db.ts), roles renamed/added, core clinic tables, demo staff, StaffDash placeholder overview. Column names `appointments.student_id` / `consultation_records.student_id` still mean "patient user id" (not renamed to avoid a risky migration). Appointments and online consultation still work on users, not on patients; visits link both.
- R2 (done): patient registration. Server helpers in src/lib/patients.ts (validation, columns), shared types/option lists in src/lib/patients-types.ts, UI in src/components/patients/*. PatientsPanel is reused by records, nurse and doctor dashboards (role decides edit rights).
- R3 (done): visits, queue and triage. Shared types/helpers: src/lib/visits-types.ts (status/priority labels, bmi, vitalFlags), src/lib/visits.ts (VISIT_SELECT join, cleanTriage validation). API: /api/visits (GET day list, POST check-in), /api/visits/expected, /api/visits/[id] (PATCH start_triage|cancel|set_priority|assign_doctor), /api/visits/[id]/triage (GET, PUT). UI: src/components/visits/{queue-panel,check-in-sheet,triage-sheet}.tsx; sheets use a keyed inner form component so no setState-in-effect lint errors. Visit status flow so far: registered -> triage -> waiting_doctor. NEXT: R4 (doctor consultation on visits: doctor queue, SOAP, ICD-10 picker, set in_consultation/awaiting_lab/awaiting_pharmacy/completed).
- Testing tip: background processes die when a bash call ends, so start `next dev` and run curl tests in the SAME command.
- R4a (done): doctor consultation on visits. Migration 004_visit_consultation. Shared types: src/lib/consultation-types.ts (ConsultationData, DiagnosisItem, LabRequestRow, LAB_TEST_GROUPS); server helpers src/lib/consultation.ts (loadConsultation prefills notes from check-in + triage + patient allergies; statusAfterConsultation = awaiting_lab > awaiting_pharmacy > completed). API: GET/PUT /api/consultation/[visitId] (PUT body: record, diagnoses[], prescription{items,instructions}, send_prescription, finish), POST/DELETE /api/consultation/[visitId]/labs, GET /api/icd10?q=, PATCH /api/visits/[id] action start_consultation. UI: src/components/consultation/visit-consultation.tsx, src/components/visits/doctor-queue.tsx (doctor menu "Patient queue"). Visit-based prescriptions use rx_no prefix RXV-. Old appointment-based record/prescription screens (online consultation) still work unchanged. (R5 below implemented the lab/pharmacy hand-offs.)
- R5 (done): laboratory + pharmacy. src/lib/ancillary-types.ts; advanceVisit() in src/lib/consultation.ts is the single place that moves a visit after lab/pharmacy work. Real visit flow now verified end to end by API test: registered -> (triage) waiting_doctor -> in_consultation -> [doctor Finish] awaiting_lab -> [all labs resulted] back to in_consultation (doctor reviews, Finish again) -> awaiting_pharmacy -> [dispensed] completed. API: /api/lab/requests (+ /[id] PATCH collect|result), /api/pharmacy/prescriptions (+ /[id] PATCH dispense). UI: src/components/lab/lab-worklist.tsx, src/components/pharmacy/dispensing-list.tsx. Only visit-based prescriptions appear in pharmacy (online-consultation prescriptions remain printable forms for the patient). NEXT: R4b referral + medical certificate (printable), R4c printable visit prescription, then R6 chart/portal, R7 reports/audit, R8 docs.
- R4b + R4c (done, Dec 2026): printable documents. src/lib/documents-types.ts (types, CERT_LABEL, REFERRAL_DEPARTMENTS), src/lib/documents.ts (docNo, loadCertificate/loadReferral/listVisitDocs/loadVisitPrescription; owner ids are returned beside the doc so routes can check patient ownership). API: GET+POST /api/consultation/[visitId]/documents (doctor; POST body kind=certificate|referral), GET /api/documents/[kind]/[id] (clinical staff any, patient own only), GET /api/prescriptions/visit/[visitId] (patient only own and only once sent). UI: src/components/consultation/{letterhead,clinic-documents}.tsx; new "Docs" tab in visit-consultation.tsx. No migration was needed (tables came from 003). Verified by API test: numbering, validation, 403 for nurse, patient sees own only. NEXT: R6 patient chart + portal, then R7 reports/audit viewer, R8 docs.
- R6 (done, Dec 2026): patient chart + portal. Shared types src/lib/chart-types.ts; server loader src/lib/chart.ts `loadChart(patientId, 'staff'|'patient')` is the ONLY place that decides what each audience sees (patient audience drops history/examination, unresulted labs, unsent prescriptions, not-yet-started visits; private notes are never selected). API: GET /api/patients/[id]/chart (doctor/nurse/admin), GET /api/patients/me/chart (patient), POST/DELETE /api/patients/[id]/immunizations (nurse/doctor; delete also admin). UI: src/components/chart/patient-chart.tsx (mode='staff'|'patient'); mounted in PatientsPanel ProfileSheet (tab "Medical record", hidden from records role) and in the patient dashboard ("My health record"). API-tested for privacy and roles (see git log); the UI was typechecked and linted but NOT clicked through in a browser yet - do a visual pass on a deployed build. NEXT: R7 reports + audit viewer + admin Patients menu, then R8 docs.
