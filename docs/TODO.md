# BUK Clinic — Work Plan (update after EVERY batch, then commit + push)

Legend: [x] done · [ ] pending · [~] in progress

Project topic: **Design and Implementation of a Web-Based Patient Registration, Medical Records and Consultation
Management System for BUK Clinic.** Design reference: `docs/SYSTEM_DESIGN.md`. Handover prompt: `docs/HANDOVER.md`.

## Done before the redesign (Nov 2026)
- [x] BUK Turquoise theme, real crest + campus photos, landing/auth pages
- [x] Appointments (student books, doctor schedules, slot rules), chat messages
- [x] Online consultation with Jitsi (JaaS tokens, doctor = moderator), pre-call camera test
- [x] Doctor consultation record + prescription, formal printable prescription form, student Prescriptions page
- [x] Admin dashboard (users, schedules, appointments, charts)

## Redesign roadmap (in order; do the first unchecked batch)
### R0 — Audit and planning
- [x] Audit repo, write docs/SYSTEM_DESIGN.md, rewrite TODO and HANDOVER
### R1 — Foundation: migrations, roles, core tables
- [x] src/lib/migrations.mjs versioned migrations (001_baseline, 002_roles, 003_clinic_core), run automatically from db.ts (no manual SQL; tested on fresh and legacy databases)
- [x] Roles: `student` renamed `patient`; added `records`, `nurse`, `lab`, `pharmacist` (src/lib/roles.ts)
- [x] Tables: patients (backfilled from existing patient users, patient_no BUKC-YYYY-00001), visits, triage, diagnoses, icd10_codes (67 seeded), lab_requests, medical_certificates, referrals, immunizations, audit_log; prescriptions gained visit_id + dispensing columns
- [x] Demo staff accounts (records@, nurse@, lab@, pharmacy@buk.edu.ng, password Staff123!) in demo-seed.ts and scripts/migrate.mjs; audit helper src/lib/audit.ts
- [x] Dashboard shell supports every role; staff overview with live counts (/api/clinic/summary); admin can create any staff role
- [x] Self-registration now also creates the patient record
### R2 — Patient registration module (records officer)
- [x] API: GET/POST /api/patients (search by name, patient no, matric/staff no, phone; duplicate detection by ID no and name+DOB), GET/PATCH /api/patients/[id] (records/admin all fields, nurse/doctor clinical fields only), GET /api/patients/me
- [x] UI: Patients section for records, nurse and doctor (search, registration/edit sheet, profile with Biodata / Medical info / Next of kin tabs)
- [x] Printable patient card (src/components/patients/patient-card.tsx); optional portal login created at registration; audit log entries for register/view/update/search
- [x] (photo + QR done in R12a; admin "Patients" menu done in R7)
### R3 — Visits, queue and triage
- [x] Check-in (walk-in, follow-up, emergency, or from today's booked appointment): POST /api/visits, GET /api/visits/expected; queue numbers per day; duplicate open check-in blocked
- [x] Daily queue (GET /api/visits, sorted emergency > urgent > routine then queue no.) — QueuePanel in src/components/visits, shown to records + nurse as "Check-in & queue" / "Queue & triage", auto-refresh 15 s
- [x] Nurse triage (PUT /api/visits/[id]/triage): vitals with range validation, BMI auto, abnormal-vital warnings, priority, "Save & send to doctor" sets status waiting_doctor
- [x] (doctor queue done in R4; admin "Today's queue" menu added in R14; printable queue ticket in R12b; SMS reminders remain out of scope — no messaging gateway)
### R4 — Consultation (doctor) on top of visits
- [x] Doctor queue ("Patient queue" in doctor menu), visit-based consultation sheet (notes/SOAP, ICD-10 diagnosis picker, prescription, lab requests); migration 004 makes consultation_records/prescriptions visit-keyed (appointment_id + student_id now optional)
- [x] Lab requests from consultation (POST/DELETE /api/consultation/[visitId]/labs); results display in the consultation when the lab completes (R5 writes them)
- [x] R4b: referral letter + medical certificate: doctor "Docs" tab in the consultation sheet; POST/GET /api/consultation/[visitId]/documents, GET /api/documents/[kind]/[id]; printable sheets (src/components/consultation/clinic-documents.tsx); numbers MC-YYMM-00001 / REF-YYMM-00001
- [x] R4c: printable visit prescription: GET /api/prescriptions/visit/[visitId]; PrescriptionDialog takes `visitId`; "View / print prescription" button in the Rx tab
- [x] (certificates/referrals in the patient portal done in R6 Documents tab; doctor/nurse/admin reprint them from the chart's Documents tab — the records desk is intentionally chart-less, so it cannot reprint)
### R5 — Laboratory and pharmacy
- [x] Lab worklist (lab menu "Lab worklist"): collect sample, enter result (value, unit, reference range, flag, comment); GET /api/lab/requests, PATCH /api/lab/requests/[id]; results show in the doctor's consultation Labs tab
- [x] Pharmacy dispensing (pharmacist menu "Dispensing"): GET /api/pharmacy/prescriptions, PATCH .../[id] action dispense; allergy warning; completes the visit
- [x] (all done: patient portal results in R6; printable lab report + queue ticket in R12b; drug stock list in R9)
### R6 — Medical record (patient chart) and portal
- [x] Chart (staff): GET /api/patients/[id]/chart (doctor, nurse, admin; records officers excluded on purpose). UI src/components/chart/patient-chart.tsx = tabs Summary / Visits timeline / Vitals trend chart + table / Lab results / Medicines / Vaccines (nurse+doctor can add/remove, POST/DELETE /api/patients/[id]/immunizations) / Documents. Shown as the "Medical record" tab in the patient profile sheet (PatientsPanel) for doctor and nurse
- [x] Patient portal: "My health record" menu item (student-dash.tsx section `record`) using GET /api/patients/me/chart: same tabs, but only visits the doctor has started, completed lab results, sent prescriptions; never history/examination text or private notes
- [x] (photo + QR on card done in R12a; chart print/PDF summary in R12b; admin "Patients" menu done in R7; allergy alert banner inside the consultation sheet already exists)
### R7 — Reports, audit and admin
- [x] Reports (admin menu "Reports"): GET /api/admin/reports?from&to (max 366 days) -> totals, visits/day, top diagnoses, category/gender/visit-type split, doctor workload, top lab tests; CSV via ?format=csv&report=visits|per_day|diagnoses|workload (formula-injection safe, visit list has no patient names). Logic src/lib/reports.ts, UI src/components/admin/reports-panel.tsx
- [x] Audit log viewer (admin menu "Audit log"): GET /api/admin/audit?q&action&before (50 per page), UI src/components/admin/audit-panel.tsx. Admin "Patients" menu added (PatientsPanel role=admin). Role management for all staff roles was already in Users (STAFF_ROLES)
- [x] (audit logins and audit CSV done in R8; report print view not pursued — the browser print dialog on each printable covers it; wait-time statistics done in R13a)
### R8 — Security and account management (Dec 2026 continuation)
- [x] R8a: migration 005_security (users.last_login_at, failed_logins, locked_until, must_change_password); login audits success/failure/blocked; lockout 15 min after 5 failures; admin Users: Reset password (temp password, forces change), Unlock, last-login display; activate/deactivate now audited; change-password audited and clears the flag; banner in app shell
- [x] R8b: audit CSV export (GET /api/admin/audit?format=csv, max 5000 rows, button in Audit log); last-login display done in R8a
### R9 — Pharmacy stock (formulary + inventory)
- [x] R9a: migration 006_pharmacy_stock: drugs (47 seeded common drugs) + stock_movements ledger (stock = SUM(qty)); APIs /api/pharmacy/drugs (GET for doctor/pharmacist/admin, POST), /drugs/[id] PATCH, /api/pharmacy/stock (GET alerts or ?drug_id history, POST receive|adjust); UI src/components/pharmacy/stock-panel.tsx (pharmacist + admin menu "Drug stock")
- [x] R9b: dispensing takes optional lines [{drug_id, qty}] and deducts stock (409 if insufficient); dispensing list has per-item formulary + qty inputs; doctor prescription drug field autocompletes from formulary (datalist, shows in/out of stock); low-stock and expiry alert banners in stock panel
- [ ] (future nice-to-have, not blocking: low-stock count on pharmacist overview; per-batch expiry tracking; dispensing history report — the stock panel already has low-stock/expiry alerts and per-drug movement history)
### R10 — Nursing and follow-up
- [x] R10a: migration 007_nursing_notes; GET/POST /api/visits/[id]/nursing (nurse/admin add, doctor read; append-only, never patients); UI src/components/visits/nursing-notes.tsx ("Notes" button on nurse queue rows, read-only "Nursing" tab in doctor consultation). Types: nurse types: observation/procedure/medication_given/education/other
- [x] R10b: GET /api/followups?days=N (overdue 30 days back included; hidden once patient has a later visit) + FollowUpsPanel (menu "Follow-ups" for records, nurse, doctor). Patient portal already showed follow-up dates in My health record (R6)
- [x] (nursing notes inside the printable chart summary done in R12b; SMS/WhatsApp reminders remain out of scope for now — no messaging gateway)
### R11 — Billing and payments (clinic management)
- [x] R11a: migration 008_billing (services price list seeded with PLACEHOLDER prices, invoices, invoice_items, payments, drugs.unit_price). Records officer handles payment (no separate cashier role); admin sets prices/discounts, waives, voids, reopens. APIs: /api/billing/invoices (GET list, POST from visit_id: auto-charges consultation by visit type, lab tests, medical certificate, dispensed drugs with unit price), /invoices/[id] (GET, PATCH add_item|remove_item|refresh|set_discount|waive|void|reopen), /invoices/[id]/payments (POST, receipt no RCT-YYMM-00001), /api/billing/services (+ /[id]). UI src/components/billing/{invoice-sheet,billing-panel,price-list}.tsx; records menu "Billing", admin menu "Billing" (Invoices + Price list), "Bill" button on queue rows, drug price column in Drug stock
- [x] R11b (Dec 2026): printable invoice + receipt (src/components/billing/invoice-print.tsx, .rx-print-area + Letterhead; "Print" in the invoice sheet, printer icon on each payment = receipt, running balance after that payment); daily revenue report: /api/admin/reports?report=revenue (+ &format=csv) = payments by day/method, invoiced, discounts, waived, current outstanding; Reports panel now has "Clinic activity" / "Revenue" tabs (stacked per-day chart, method cards, invoicing summary); patient portal "My bills" (read-only list + view/print own invoice, GET /api/patients/me/invoices; patient may GET own /api/billing/invoices/[id] only, 404 for anyone else's). Refunds still NOT supported (void blocked once a payment exists)
### R12 — Patient identity and printable reports
- [x] R12a (Dec 2026): patient photo + QR on card. Migration 009_patient_photo (patients.photo_url TEXT). API POST/DELETE /api/patients/[id]/photo (records/admin only; data:image/(jpeg|png|webp);base64, max 400 KB data URL; audited photo_upload/photo_remove). Client resizes to <=320 px JPEG q0.85 via canvas before upload (src/components/patients/photo-upload.tsx: PatientPhoto avatar + camera/trash badges). PATIENT_COLUMNS_WITH_PHOTO adds the photo to single-patient GETs only (search lists stay small); Patient.photo_url typed. Card: photo box prints the real photo, QR of the patient number below it (src/components/patients/qr-code.tsx, qrcode-generator dep, inline SVG; verified by decoding with jsQR in a node test). PatientCardDialog refetches the patient so the photo is fresh.
- [x] R12b (Dec 2026): printable lab report + chart summary + queue ticket. Lab report: GET /api/lab/report?visit_id=N (doctor/nurse/lab/admin; patient sees own visit, completed tests only, 404 otherwise; audited), src/components/lab/lab-report.tsx (A4 sheet, letterhead, results table with flags/reference, interim warning while tests pending; "Report" button in lab worklist, "Lab report" per visit in chart Visits tab, "Print lab report" in the doctor consultation Labs tab). LAB_SELECT moved to src/lib/lab-select.ts (shared). Chart summary: src/components/chart/chart-summary.tsx (A4: photo header, allergies/chronic, visits table, recent vitals, nursing notes (staff only), immunisations, documents); "Print summary" button on the chart (staff and patient portal — patient copy excludes clinician text via loadChart). loadChart now returns nursing_notes per visit (staff audience only; ChartVisit.nursing_notes). Queue ticket: src/components/visits/queue-ticket.tsx (queue number, patient, priority/type, QR of patient number); check-in hands the fresh ticket to a QueueTicketDialog (printing from a vaul sheet is unreliable, so the dialog is portaled), queue rows have a "Ticket" reprint button.
### R13 — Operations polish
- [x] R13a (Dec 2026): wait-time statistics (avg minutes check-in→triage, triage→doctor, check-in→completed, in /api/admin/reports wait_times + "Average waiting times" card in Reports); public queue display board: /queue-board page (no login, numbers only, dark TV layout, 10 s refresh) + GET /api/queue-board (serving / at lab / at pharmacy / waiting queue numbers / completed count, never patient names); notifications bell in the app shell top bar (src/components/dashboard/notifications-bell.tsx, polls /api/notifications every 60 s) — login now stores the PREVIOUS login in the notif_since cookie, and the feed shows events since then: doctor = resulted labs on their visits + waiting count + today's appointments; patient = sent prescriptions + own completed labs; lab = pending tests; pharmacist = prescriptions to dispense; records/nurse/admin = checked-in/triage count
- [x] R13b (Dec 2026): clinic settings. Migration 010_clinic_settings (key/value table seeded with PLACEHOLDER defaults). Public GET /api/clinic/settings + admin PUT (whitelisted keys, length caps, audited). src/lib/clinic-settings.ts (pure types/defaults — server-safe) and clinic-settings-client.ts (useClinicSettings hook with a module cache; split because a server route cannot import react hooks). Admin menu "Clinic settings" -> src/components/admin/settings-panel.tsx. Used by: Letterhead (name, clinic name, address, phone, email under the crest), SignatureBlock, queue ticket header, /queue-board header + working-hours footer. Placeholders flagged in the panel for the admin to replace.
### R14 — Documentation and final verification
- [x] R14a (Dec 2026): landing page copy for the new scope (hero "on record and on time", stats, 3-step journey, 7 FAQs incl. record privacy + bills), footer describes the record system and links /queue-board; README rewritten for the full system (features by role, workflow, demo logins for all 7 roles, docs index)
- [x] R14b (Dec 2026): docs/USER_MANUAL.md (every screen, role by role) and docs/DIAGRAMS.md (Mermaid ERD, use-case overview, visit state machine, consultation sequence, system architecture, privacy model) for the project report
- [x] R14c (Dec 2026): verification. `next build` succeeds (all routes); scripts/e2e.sh = full API regression on a FRESH database against the production build — 37/37 passed (logins x7, register+portal account, photo, check-in, triage, nursing note, consultation+rx+labs, lab result, dispensing with stock, invoice+payment, reports+wait times+revenue, audit, settings, patient privacy incl. nursing notes and history never sent to patient). Browser check (agent-browser): landing, queue-board (with clinic settings), login flows, patient portal chart tabs + My bills, records queue + patients — no console errors. db.ts now creates ./db before PGlite (PGlite does not mkdir -p). Lesson: kill ALL next processes (pkill -f next-server) before rm -rf db — a stale server with unlinked PGlite files answers from cache and 500s with "could not open file base/5/…".

### R15 — Academic project documentation (Dec 2026)
- [x] Full project documentation written to departmental guideline (5 chapters, each >= 8 pages; preliminary pages; APA 7th references; appendices A-C): docs/PROJECT_DOCUMENTATION.docx (+ PDF preview docs/PROJECT_DOCUMENTATION.pdf). 79 pages, 26 figures (9 methodology diagrams rendered from Mermaid, 15 live-app screenshots, 2 result charts), 12 tables, 21 verified references, equations in Word math objects, TOC as a field (right-click -> Update Field in Word), front-matter roman + body arabic page numbers, Lists of Figures/Tables with page numbers
- [x] Figures: methodology diagrams (SDLC, as-is, to-be, architecture, use-case, class, sequence, state, ERD) generated with mermaid-cli; screenshots taken from the RUNNING production build with a seeded clinic day (5 visits in 5 states, a full malaria visit completed incl. invoice and part-payment); e2e coverage + response-time charts from real measurements
- [x] Verification evidence quoted in Chapter 4: 37/37 e2e pass on a fresh DB + measured median API times (2.3-76 ms); privacy checks highlighted
- [ ] (optional polish before printing) fill the blank name/matric/supervisor fields on the cover and certification pages; supervisor name in the acknowledgements; adjust the department/faculty line if your unit differs; confirm the seeded-price caveat if the clinic tariff is set

### R16 — Live deep UAT (Dec 2026)
- [x] scripts/uat-deep.sh: deep acceptance suite (179 checks, run after e2e.sh on the same DB) — auth hardening (lockout 429 + admin unlock + deactivate), self-registration validation, patient registration (duplicates, field-level role limits, photo rules), appointments (double-book, past date, cancel), visits (duplicate check-in, triage ranges, priority, queue-board privacy), consultation (ICD-10, certificate/referral numbering, rx send rules), lab (collect/result, double result), pharmacy (over-dispense, negative qty, ledger math), billing (auto-charges, payment/discount/void rules, waive/reopen, price-list roles), admin (staff create, reset-password flow, report range rules, CSV, schedule overlap), messaging, notifications, settings, follow-ups. 179/179 on the production build.
- [x] Browser walkthrough (agent-browser, headless Chromium): 7 roles + 4 public pages, 40+ screens, ~60 interactions, full visit lifecycle once entirely through the UI, 50 screenshots — 0 console errors, 0 page errors.
- [x] Verdict: PASS (37 e2e + 179 deep = 216/216). Findings: 6 low/info observations (docs/UAT.md) — F-01 lab result before collection (process gap), F-02 rx send needs same-request diagnosis (API contract), F-03 optional patient sex, F-04 settings silent truncation, F-05 report range swap, F-06 consultation tab strip overlay. None blocking; deliverable: BUK_Clinic_UAT_Report.docx (+ PDF, + uat-screenshots/).
- [x] (maintenance release R17) all six UAT findings fixed and re-verified — see R17 below
- [ ] (future maintenance release) SMS/WhatsApp reminders; browser-visual pass on a real Vercel deploy

### R17 — UAT findings fix release (Dec 2026)
- [x] F-01 (process integrity): PATCH /api/lab/requests/[id] now REJECTS action=result unless status = 'collected' (409 "Collect the sample before entering a result"); lab worklist UI shows "Enter result" only on collected rows. UAT re-run: result-before-collect = 409
- [x] F-02 (API contract): PUT /api/consultation/[visitId] falls back to the STORED diagnoses when the body omits `diagnoses` (stored list kept, used for the send-prescription validation); a body that includes `diagnoses` still replaces the list. UAT re-run: rx-only PUT = 200
- [x] F-03 (data quality): patient sex is REQUIRED at registration — POST /api/patients (cleanPatientInput requireSex), POST /api/auth/register (self-registration validates sex male|female and writes it into the patient row), records PatientFormSheet (sex select required, no "Not stated"), /register page (male/female radio pair). Existing null-sex rows are untouched (historical data)
- [x] F-04: clinic settings PUT rejects values over their SETTING_MAX cap with 400 + a named message instead of silently truncating; settings panel inputs now carry maxLength
- [x] F-05: report ranges with from > to are rejected with 400 ("the start date must not be after the end date") instead of being swapped silently; the Reports UI already constrains dates (min/max) so it is unaffected
- [x] F-06 (cosmetic): consultation sheet TabsList had grid-cols-5 for SIX triggers (the 6th wrapped under the scroll area) — now grid-cols-6 + shrink-0 + relative z-10
- [x] Verification: `npx tsc --noEmit` clean, `next build` clean, scripts/e2e.sh 37/37, scripts/uat-deep.sh 185/185 (was 179 checks; +4 new guard checks + +2 lab-flow steps) on a fresh DB production build
- [x] docs/UAT.md findings table updated to Fixed/verified; TODO + HANDOVER updated (this entry)

## Nice-to-haves after the redesign (not blocking)
- Low-stock count on pharmacist overview; per-batch expiry tracking; dispensing history report
- SMS/WhatsApp reminders (needs a messaging gateway)
- Browser-visual pass on a real Vercel deploy
- Report print view (browser print on each printable covers it)
