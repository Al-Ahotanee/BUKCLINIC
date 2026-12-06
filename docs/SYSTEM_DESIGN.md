# Web-Based Patient Registration, Medical Records and Consultation Management System for BUK Clinic

Project topic (Dec 2026). This file is the design reference. Update it when the design changes.

## 1. Users and roles (RBAC)
| Role (users.role) | Who | Main duties |
|---|---|---|
| `patient` | Student, staff member or dependant with a portal account | Book appointments, online consultation, view own record summary, prescriptions, lab results, certificates, messages |
| `records` | Records officer / front desk | Register patients, search records, check patients in (create visit), manage queue, print patient card |
| `nurse` | Triage nurse | Record vitals (triage), set priority, send to doctor, immunisations, nursing notes |
| `doctor` | Medical officer | Consultation (SOAP), diagnosis (ICD-10), prescriptions, lab requests, referrals, medical certificates, video consultation |
| `lab` | Lab scientist | See lab requests, collect sample, enter results |
| `pharmacist` | Pharmacist | See sent prescriptions, dispense, stock list |
| `admin` | Clinic administrator | Users and roles, doctor schedules, reports, audit log, system settings |

Note: before Dec 2026 the portal role was called `student`; migration `002_roles` renames it to `patient`.

## 2. Modules
1. **Authentication and access control** (JWT cookie, role checks in every API, audit log)
2. **Patient registration** (biodata, patient number, next of kin, allergies, chronic conditions, patient card)
3. **Medical records** (patient chart: timeline of visits, vitals, diagnoses, prescriptions, labs, immunisations, certificates)
4. **Appointments** (booking, doctor schedules, slot rules) and **online consultation** (Jitsi video + chat)
5. **Visit and queue management** (check-in, triage, waiting list, status flow)
6. **Consultation** (SOAP note, ICD-10 diagnoses, treatment plan, follow-up)
7. **Prescriptions and pharmacy** (formal prescription form, dispensing)
8. **Laboratory** (requests, results, flags)
9. **Referrals and medical certificates** (sick leave, fitness, referral letter)
10. **Reports and analytics** (visits per day, top diagnoses, gender/category split, workload per doctor)
11. **Administration** (users, schedules, audit trail)

## 3. Visit workflow
`registered` (records officer checks in) -> `triage` (nurse vitals) -> `waiting_doctor` -> `in_consultation` -> optional `awaiting_lab` -> optional `awaiting_pharmacy` -> `completed` (or `cancelled`).
Appointments feed this flow: a booked appointment becomes a visit when the patient is checked in or when the doctor opens the consultation.

## 4. Data model (PostgreSQL, Neon in production, PGlite for local preview)
- `users` (login accounts, all roles)
- `patients` (patient_no, biodata, blood group, genotype, allergies, chronic conditions, next of kin, optional `user_id` link to a portal account)
- `appointments`, `schedules`, `messages` (existing)
- `visits` (patient, optional appointment, doctor, type, priority, status, queue number, complaint)
- `triage` (visit vitals: BP, temperature, pulse, respiratory rate, SpO2, weight, height, BMI, pain score)
- `consultation_records`, `prescriptions` (existing, keyed by appointment; gain `visit_id`)
- `diagnoses` (visit, ICD-10 code, description, primary/secondary)
- `icd10_codes` (searchable shortlist of common codes)
- `lab_requests` (visit, test, priority, status, result, unit, reference range, flag)
- `medical_certificates`, `referrals`, `immunizations`
- `audit_log` (who did what to which record, when)
- `schema_migrations` (applied migration ids)

Migrations live in `src/lib/schema.ts` and run automatically (idempotent) on the first database query of each server instance. No manual SQL is needed on Neon.

## 5. Non-functional
Security: role checks server-side on every route, private clinical notes never sent to patients, audit log of record access and changes, bcrypt passwords, httpOnly JWT cookie. Privacy: patients only ever read their own data.
Usability: mobile friendly, BUK Turquoise Blue theme, printable forms (prescription, patient card, certificate, referral).
