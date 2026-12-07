# BUK Clinic System — User Manual

How to use the system, role by role. Demo accounts (embedded database): see `README.md`.
Every screen below is reached from the left sidebar after logging in at `/login`.

## 1. Patient (portal)

| Section | What you do |
| --- | --- |
| **Overview** | Today's appointments, unread messages, quick links. |
| **Book appointment** | Choose a doctor, a date and a free slot. Pick *In person* or *Online*. |
| **My appointments** | Upcoming and past visits. Reschedule or cancel a booked visit; join an online visit with the **Join call** button. |
| **My health record** | Your visits, vitals taken at triage, lab results (once completed), prescriptions sent to you, certificates and referrals issued to you, follow-up dates and vaccinations. **Print summary** makes an A4 PDF copy. |
| **Prescriptions** | Prescriptions the doctor has sent — open the formal clinic form and print/save it. |
| **My bills** | Each clinic invoice: total, paid, balance. Open it to view or print it; each payment has a printable receipt. |
| **Consult online** | The telemedicine hub. Three channels: **Video consultation** (your booked online visit), **Chat with a doctor** (live chat, automatically connected to the next free doctor who is online — if nobody is online you queue and can switch to the AI assistant while you wait), and **AI health assistant** (instant general guidance — counselling only, never a diagnosis or prescription). The chat opens as a full window; messages update every few seconds. |
| **Messages** | Private one-to-one chat with clinic doctors (8-second polling). |
| **Profile** | Phone number, passport photo and password change. |

Privacy: you only ever see your own data. The doctor's private clinical notes are never shown to you.
Every access to your record is logged.

## 2. Records officer (records desk)

| Section | What you do |
| --- | --- |
| **Overview** | Live counts: patients, today's visits, waiting, appointments. |
| **Patients** | Search (name, patient no., matric/staff no., phone). **Register patient** opens the full registration form (biodata, next of kin, category). Duplicate ID numbers are blocked. Open a patient to edit demographics, upload/remove a **photo** (camera badge on the avatar), print the **patient card** (with photo + QR). Optionally create a portal login at registration. |
| **Check-in & queue** | **Check in patient** → search, choose visit type (walk-in / follow-up / emergency), priority, optional doctor and complaint. The patient gets a queue number and a printable **queue ticket**; "Ticket" on any row reprints it. Today's booked appointments are listed at the top — one click checks them in. |
| **Billing** | Invoice list with filters. **Bill** on a queue row (or open an invoice) auto-charges the visit: consultation by type, lab tests, certificate, dispensed drugs. Add/remove charges, take payments (cash / POS / transfer — a receipt number is issued), print the invoice or any receipt. |
| **Follow-ups** | Patients due (or overdue) for a follow-up visit. |
| **Messages** | Chat with doctors. |

You cannot see clinical notes — only demographics and billing.

## 3. Nurse (nursing station)

| Section | What you do |
| --- | --- |
| **Queue & triage** | The same queue view. **Triage** on a waiting patient: BP, temperature, pulse, breathing rate, SpO₂, weight, height (BMI is computed; abnormal values are flagged), pain score, notes. **Save & send to doctor** moves the patient to the doctor's queue; choose a priority. |
| **Notes** | Append-only nursing notes per visit (observation, procedure, medication given, health education, other). |
| **Patients** | Search and open patients; update clinical info (blood group, genotype, allergies, chronic conditions); record **vaccinations** in the Medical record tab; view the patient chart. |
| **Follow-ups** | Follow-up worklist. |

## 4. Doctor

| Section | What you do |
| --- | --- |
| **Overview** | Today's schedule, stats, messages. |
| **Patient queue** | Patients waiting for you (or assign a doctor at check-in). Opening a visit shows allergies and, after triage, the vitals. |
| **Consultation** | Tabs: **Notes** (complaint, history, examination, treatment plan, advice, follow-up date, private notes), **Diagnosis** (ICD-10 picker with search), **Rx** (prescription with formulary autocomplete — *Send to pharmacy* releases it), **Labs** (request tests; print the lab report when results are back), **Nursing** (read nursing notes), **Docs** (issue medical certificates and referral letters, reprint them). **Finish** routes the visit: awaiting lab → awaiting pharmacy → completed. |
| **Patients** | Full patient chart: summary, visits timeline, vitals trend chart, labs, medicines, vaccines, documents. **Print summary** (A4, includes nursing notes). |
| **Consultations / messages** | Online consultation records and secure messaging; online visits join a Jitsi video room (you are the moderator). |
| **Live chat** | The telemedicine console. Keep the page open while available — your heartbeat marks you online and waiting patients are routed to you automatically (toggle *online/away*). Shows the waiting queue (accept), your active conversations, and **AI consultations awaiting review** — read the exchange, then mark *Approve self-care* or *Call patient in*; the patient sees the verdict in the chat. |
| **Follow-ups** | Follow-up worklist. |

## 5. Laboratory

**Lab worklist** — pending tests (urgent first). *Collect sample* marks the specimen; *Enter result*
records value, unit, reference range, flag (normal / high / low / critical) and a comment. Completed
results appear instantly in the doctor's consultation. *Report* prints the visit's lab report
(interim while tests are pending).

## 6. Pharmacy

- **Dispensing** — sent prescriptions with the patient's allergy warning. Dispense with or without
  stock lines; each line deducts stock (blocked with 409 if stock is short). Dispensing completes the visit.
- **Drug stock** — the formulary (47 common seeded drugs). Receive stock (with batch and expiry),
  adjust with a reason, set unit price. Low-stock and expiry alerts; per-drug movement history.
- Stock is a ledger (`stock_movements`): on-hand = sum of movements, never edited directly.

## 7. Administrator

| Section | What you do |
| --- | --- |
| **Overview** | User counts, appointment stats, 7-day chart. |
| **Patients** | Read/search the register. |
| **Billing** | Invoices + **Price list** (the seeded prices are placeholders — set the real tariff; existing invoices never change). |
| **Reports** | *Clinic activity* (visits per day, top diagnoses, category/gender/type split, doctor workload, lab volume, **average waiting times**) and *Revenue* (collected by day/method, invoiced, discounts, waived, outstanding). CSV exports. |
| **Audit log** | Who did what, when — search, filter by action, export CSV. Includes logins (success, failure, lockouts). |
| **Users** | Create staff accounts for every role; activate/deactivate; **Reset password** (temporary password, forces a change at next login); **Unlock** after a lockout. |
| **Doctor schedules / All appointments** | Weekly schedule blocks (slot length, overlap protection); browse and cancel appointments. |
| **Clinic settings** | The clinic name, address, phone, email and working hours printed on every letterhead and shown on the queue board. |
| **Drug stock** | Same pharmacy stock view. |

## 8. Waiting room display

`/queue-board` — a public page for the TV in the waiting area: "now being attended" queue numbers,
the waiting list by number, and how many are at the laboratory / pharmacy. It never shows patient
names. It refreshes itself every 10 seconds.

## Security notes

- Passwords are bcrypt-hashed; sessions are httpOnly JWT cookies.
- 5 failed logins lock an account for 15 minutes (an administrator can unlock).
- An administrator password reset forces a change at next login (banner in the app).
- Every read/change of patient data is audited (user, action, record, time) and exportable.
