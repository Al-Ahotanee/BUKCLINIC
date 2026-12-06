# BUK Clinic — User Acceptance Testing Report (6 December 2026)

**Verdict: PASS — 216/216 automated checks passed; browser walkthrough with 0 console errors.**

**Update (R17 fix release, 6 December 2026): all six findings below are FIXED and re-verified —
e2e.sh 37/37 + uat-deep.sh 185/185 on a fresh database (the suite now probes each guard).
See the “Retest after fixes (R17)” section.**

Full report (19 pages, with figures and the complete check log): `BUK_Clinic_UAT_Report.docx`
in the project deliverables. This file is the repository summary.

## Environment

| Component | Detail |
|---|---|
| Build | `next start` production server, Next.js 16.4.6, BUILD_ID `0pR4s3KPUzKnsX8_vkLPO` |
| Database | Embedded PostgreSQL (PGlite), fresh migrations 001–010 + demo seed |
| API suites | `scripts/e2e.sh` (37 checks) and `scripts/uat-deep.sh` (179 checks, new) |
| Browser | agent-browser 0.45.0 (headless Chromium, 1440×900) — 7 roles + 4 public pages |

## Layers executed

1. **e2e regression — 37/37.** Canonical clinical path on a fresh DB (7 role logins,
   register + portal account, photo, check-in, triage, consultation + rx + labs, result,
   dispense with stock, invoice + payment, reports, audit, settings, portal privacy).
2. **Deep UAT — 179/179** (`scripts/uat-deep.sh`, run AFTER e2e.sh on the same DB):
   authentication hardening (lockout 429, unlock, deactivate), self-registration validation,
   patient registration (duplicates 409, field-level role limits, photo rules),
   appointments (double-book 409, past date 400, cancel rules), visits (duplicate
   check-in 409, triage ranges, priority, queue board privacy), consultation (ICD-10,
   certificate/referral numbering and bounds, rx send rules), laboratory (collect/result,
   double result 409), pharmacy (over-dispense 409, negative qty 400, stock ledger math
   100−10−8=82), billing (auto-charges, duplicate 409, payment bounds, discount bounds,
   void-after-payment 409, waive/reopen, price list roles), admin (staff creation,
   reset-password flow, report range rules, CSV exports, schedule overlap 409),
   messaging, notifications, clinic settings and follow-ups.
3. **Browser walkthrough — 0 errors.** 40+ screens across all seven roles and the four
   public pages, ~60 interactions, 50 screenshots (`uat-screenshots/`). Full visit
   lifecycle completed once entirely through the UI: check-in → queue ticket → triage →
   consultation (SOAP, ICD-10 picker, rx with formulary autocomplete, certificate) →
   lab collect/result → dispense with stock deduction → invoice → payment → receipt.

## Reconciliation evidence

- Stock ledger: receive +100, adjust −10, dispense −8 → 82 exactly; Amoxicillin 600 → 590 after UI dispense.
- Revenue: ₦7,200 invoiced, ₦3,500 collected (₦3,000 cash + ₦500 POS = 83%/17%) — matches all four payments.
- Document numbering continuous: MC-2612-00001/00002, REF-2612-00001, RXV-2612-00001…00005, RCT-2612-00001…00003, BUKC-2026-00001…00007.

## Findings (all Low/Info — none blocking) — ALL FIXED IN R17

| ID | Severity | Finding | Resolution (verified by retest) |
|---|---|---|---|
| F-01 | Low (process) | Lab result can be entered before sample collection (no collected-status guard; UI offers both buttons) | **Fixed** — API rejects result with 409 unless status = `collected`; worklist shows “Enter result” only on collected rows. Retest: result-before-collect = 409 |
| F-02 | Low (API contract) | `send_prescription` validates diagnoses from the request body only, not stored ones | **Fixed** — a PUT that omits `diagnoses` falls back to the stored list (kept unchanged); a body with `diagnoses` still replaces it. Retest: rx-only PUT = 200 |
| F-03 | Low (data quality) | Patient `sex` is optional (API + form); clinically relevant | **Fixed** — sex required at registration: staff API (400 without it), self-registration API + form (radio pair), records form (required select). Retest: register missing sex = 400 |
| F-04 | Info | Clinic settings over-cap values silently truncated to the per-key cap | **Fixed** — over-cap value rejected with 400 and a named message; panel inputs carry `maxLength`. Retest: 60-char phone = 400 |
| F-05 | Info | Report reversed date range silently swapped (documented normalization) | **Fixed** — reversed range rejected with 400 (“the start date must not be after the end date”); the Reports UI date pickers already constrain `min`/`max`. Retest: reversed range = 400 |
| F-06 | Low (cosmetic) | Consultation sheet tab strip click target can be covered at some scroll positions (keyboard nav works) | **Fixed** — the strip declared 5 grid columns for 6 triggers (6th wrapped); now `grid-cols-6` + `shrink-0` + `relative z-10` |

## Retest after fixes (R17, 6 December 2026)

```bash
npx next build
rm -rf db && JWT_SECRET=<secret> npx next start -p 3200
bash scripts/e2e.sh      # 37 checks  -> 37 passed, 0 failed
bash scripts/uat-deep.sh # 185 checks -> 185 passed, 0 failed
```

The deep suite grew from 179 to 185 checks: new guard probes (result-before-collect 409,
rx-only consultation PUT 200, register-missing-sex 400, settings over-cap 400 + in-cap 200,
reversed report range 400) and the PCV collect/result steps that follow the F-01 guard in the
lab flow. Existing patients registered before R17 may still have `sex = null`; the field is
required only for new registrations.

## Outstanding (deployment-level, not product defects)

- Confirm the real clinic tariff (seeded prices are placeholders).
- Production must set `DATABASE_URL` (Neon) and a strong `JWT_SECRET`.
- Repeat this UAT against the hosted deployment before go-live.

