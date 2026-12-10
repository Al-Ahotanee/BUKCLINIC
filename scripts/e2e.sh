#!/bin/bash
# Full E2E regression for the BUK Clinic system on a FRESH embedded database.
# Usage: bash scripts/e2e.sh   (runs `next start` on port 3200)
set -u
cd "$(dirname "$0")/.."
BASE=http://localhost:3200
J='-H Content-Type:application/json'
PASS=0; FAIL=0
ok(){ if [ "$1" = "$2" ]; then PASS=$((PASS+1)); echo "  ok: $3"; else FAIL=$((FAIL+1)); echo "  FAIL: $3 (expected [$2] got [$1])"; fi }
login(){ curl -s -c /tmp/e2e-$2.txt -X POST $BASE/api/auth/login $J -d "{\"email\":\"$1\",\"password\":\"$3\"}" | rg -o '"role":"[a-z]+"' | head -1; }

echo "== 1. public pages =="
for p in / /login /register /queue-board; do ok $(curl -s -o /dev/null -w "%{http_code}" $BASE$p) 200 "page $p"; done

echo "== 2. logins (7 roles) =="
ok "$(login admin@buk.edu.ng admin Admin123!)" '"role":"admin"' "admin login"
ok "$(login dr.bello@buk.edu.ng doctor Doctor123!)" '"role":"doctor"' "doctor login"
ok "$(login records@buk.edu.ng records Staff123!)" '"role":"records"' "records login"
ok "$(login nurse@buk.edu.ng nurse Staff123!)" '"role":"nurse"' "nurse login"
ok "$(login lab@buk.edu.ng lab Staff123!)" '"role":"lab"' "lab login"
ok "$(login pharmacy@buk.edu.ng pharmacy Staff123!)" '"role":"pharmacist"' "pharmacy login"
ok "$(login musa.ibrahim@student.buk.edu.ng patient Student123!)" '"role":"patient"' "patient login"
ok $(curl -s -o /dev/null -w "%{http_code}" $BASE/api/notifications) 401 "notifications w/o login = 401"

echo "== 3. records: register patient (with portal account) =="
R=$(curl -s -b /tmp/e2e-records.txt -X POST $BASE/api/patients $J -d '{"category":"student","first_name":"Test","last_name":"Patient","sex":"male","date_of_birth":"2003-05-04","phone":"08031112222","id_no":"UG99/TEST/0001","blood_group":"O+","allergies":"None known","nok_name":"Guardian","nok_phone":"08031113333","portal_email":"test.patient@student.buk.edu.ng","portal_password":"Patient123!"}')
PID=$(echo "$R" | rg -o '"id":[0-9]+' | head -1 | cut -d: -f2)
ok "$([ -n "$PID" ] && echo yes)" yes "patient created (id=$PID)"
ok "$(login test.patient@student.buk.edu.ng testpatient Patient123!)" '"role":"patient"' "portal account works"

echo "== 4. records: photo upload =="
IMG="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKgA/9k="
ok "$(curl -s -b /tmp/e2e-records.txt -X POST $BASE/api/patients/$PID/photo $J -d "{\"photo\":\"$IMG\"}" | rg -c 'data:image/jpeg')" 1 "photo uploaded"

echo "== 5. records: check in =="
V=$(curl -s -b /tmp/e2e-records.txt -X POST $BASE/api/visits $J -d "{\"patient_id\":$PID,\"type\":\"walk_in\",\"complaint\":\"Fever\"}")
VID=$(echo "$V" | rg -o '"id":[0-9]+' | head -1 | cut -d: -f2)
QN=$(echo "$V" | rg -o '"queue_no":[0-9]+' | head -1 | cut -d: -f2)
ok "$([ -n "$VID" ] && echo yes)" yes "checked in (visit=$VID queue=$QN)"

echo "== 6. nurse: triage + nursing note =="
ok "$(curl -s -b /tmp/e2e-nurse.txt -X PUT $BASE/api/visits/$VID/triage $J -d '{"bp_systolic":120,"bp_diastolic":80,"temperature":38.1,"pulse":88,"weight":65,"height":170,"send_to_doctor":true}' | rg -o '"status":"waiting_doctor"')" '"status":"waiting_doctor"' "triage sent to doctor"
ok "$(curl -s -b /tmp/e2e-nurse.txt -X POST $BASE/api/visits/$VID/nursing $J -d '{"note_type":"observation","note":"Alert, no distress"}' | rg -o '"ok":true')" '"ok":true' "nursing note"

echo "== 7. doctor: consultation =="
curl -s -b /tmp/e2e-doctor.txt -X PATCH $BASE/api/visits/$VID $J -d '{"action":"start_consultation"}' >/dev/null
ok "$(curl -s -b /tmp/e2e-doctor.txt -X PUT $BASE/api/consultation/$VID $J -d '{"record":{"history":"2 days fever","examination":"Febrile","diagnosis":"Malaria"},"diagnoses":[{"icd10_code":"B54","description":"Unspecified malaria"}],"prescription":{"items":[{"drug":"Paracetamol 500 mg tablet","dosage":"1 tab","frequency":"8 hourly","duration":"3 days"}],"instructions":"Fluids"},"send_prescription":true}' | rg -o '"ok":true')" '"ok":true' "consultation saved + rx sent"
curl -s -b /tmp/e2e-doctor.txt -X POST $BASE/api/consultation/$VID/labs $J -d '{"tests":[{"test_name":"Malaria parasite (MP) test"}]}' >/dev/null
ok "$(curl -s -b /tmp/e2e-doctor.txt -X PUT $BASE/api/consultation/$VID $J -d '{"finish":true,"record":{"diagnosis":"Malaria"},"diagnoses":[{"icd10_code":"B54","description":"Unspecified malaria"}]}' | rg -o '"status":"awaiting_lab"' | head -1)" '"status":"awaiting_lab"' "finish -> awaiting lab"

echo "== 8. lab: collect + result =="
LID=$(curl -s -b /tmp/e2e-lab.txt "$BASE/api/lab/requests?view=pending" | python3 -c "import sys,json; rs=json.load(sys.stdin)['requests']; print([r['id'] for r in rs if r['visit_id']==$VID][0])")
curl -s -b /tmp/e2e-lab.txt -X PATCH $BASE/api/lab/requests/$LID $J -d '{"action":"collect"}' >/dev/null
ok "$(curl -s -b /tmp/e2e-lab.txt -X PATCH $BASE/api/lab/requests/$LID $J -d '{"action":"result","result_value":"Positive","flag":"critical"}' | rg -o '"ok":true')" '"ok":true' "lab result"
ok "$(curl -s -b /tmp/e2e-doctor.txt -X PUT $BASE/api/consultation/$VID $J -d '{"finish":true,"record":{"diagnosis":"Malaria"},"diagnoses":[{"icd10_code":"B54","description":"Unspecified malaria"}]}' | rg -o '"status":"awaiting_pharmacy"' | head -1)" '"status":"awaiting_pharmacy"' "finish -> awaiting pharmacy"

echo "== 9. pharmacy: dispense =="
RXID=$(curl -s -b /tmp/e2e-pharmacy.txt $BASE/api/pharmacy/prescriptions | python3 -c "import sys,json; rs=json.load(sys.stdin); rs=rs.get('prescriptions', rs); print([r['id'] for r in rs if r.get('visit_id')==$VID][0])")
ok "$(curl -s -b /tmp/e2e-pharmacy.txt -X PATCH $BASE/api/pharmacy/prescriptions/$RXID $J -d '{"action":"dispense","lines":[{"drug_id":1,"qty":9}]}' | rg -o '"ok":true')" '"ok":true' "dispensed with stock"

echo "== 10. records: billing =="
INV=$(curl -s -b /tmp/e2e-records.txt -X POST $BASE/api/billing/invoices $J -d "{\"visit_id\":$VID}")
IID=$(echo "$INV" | rg -o '"id":[0-9]+' | head -1 | cut -d: -f2)
ok "$([ -n "$IID" ] && echo yes)" yes "invoice created (id=$IID)"
ok "$(curl -s -b /tmp/e2e-records.txt -X POST $BASE/api/billing/invoices/$IID/payments $J -d '{"amount":500,"method":"pos","reference":"POS-001"}' | rg -o '"status":"partial"')" '"status":"partial"' "payment recorded"

echo "== 11. admin: reports, audit, settings =="
ok "$(curl -s -b /tmp/e2e-admin.txt "$BASE/api/admin/reports?from=2026-01-01&to=2026-12-31" | rg -c '"wait_times"')" 1 "activity report with wait times"
ok "$(curl -s -b /tmp/e2e-admin.txt "$BASE/api/admin/reports?report=revenue&from=2026-01-01&to=2026-12-31" | rg -c '"collected"')" 1 "revenue report"
ok "$(curl -s -b /tmp/e2e-admin.txt "$BASE/api/admin/audit?q=photo" | rg -c 'photo_upload')" 1 "audit finds photo_upload"
ok "$(curl -s -b /tmp/e2e-admin.txt -X PUT $BASE/api/clinic/settings $J -d '{"phone":"+234 000 000 0000"}' | rg -c '"phone"')" 1 "settings update"

echo "== 12. patient portal =="
ok "$(curl -s -b /tmp/e2e-patient.txt $BASE/api/patients/me/chart | rg -c '"visits"')" 1 "my chart"
ok "$(curl -s -b /tmp/e2e-patient.txt $BASE/api/patients/me/invoices | rg -c '"invoices"')" 1 "my invoices"
ok "$(curl -s -b /tmp/e2e-testpatient.txt $BASE/api/patients/me/chart | rg -c '"nursing_notes":\[\]')" 1 "own visits listed but nursing notes empty for patient"
ok "$(curl -s -b /tmp/e2e-testpatient.txt $BASE/api/patients/me/chart | rg -c 'Alert, no distress' || echo 0)" 0 "nursing note text never sent to patient"
ok "$(curl -s -b /tmp/e2e-testpatient.txt $BASE/api/patients/me/chart | rg -c '2 days fever' || echo 0)" 0 "doctor history text never sent to patient"
ok "$(curl -s -b /tmp/e2e-patient.txt $BASE/api/lab/report?visit_id=$VID | rg -c 'Visit not found')" 1 "other patient's lab report hidden"

echo "== 13. lab report + queue board =="
ok "$(curl -s -b /tmp/e2e-lab.txt "$BASE/api/lab/report?visit_id=$VID" | rg -c '"resulted_by_name"')" 1 "lab report with result info"
ok "$(curl -s $BASE/api/queue-board | rg -c '"serving"')" 1 "public queue board API"

echo "== 14. telemedicine (presence, routing, chat, AI) =="
ok "$(curl -s -b /tmp/e2e-patient.txt $BASE/api/presence | rg -c '"online_doctors":0')" 1 "no doctors online before heartbeat"
ok "$(curl -s -b /tmp/e2e-doctor.txt -X POST $BASE/api/presence $J -d '{"accepting_chats":true}' | rg -c '"online_doctors":1')" 1 "doctor goes online via heartbeat"
T=$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/sessions)
TS=$(echo "$T" | rg -o '"id":[0-9]+' | head -1 | cut -d: -f2)
ok "$(echo "$T" | rg -c '"status":"active"')" 1 "chat auto-routed to the free online doctor"
ok "$(echo "$T" | rg -c 'Aisha Bello')" 1 "assigned doctor named"
ok "$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/sessions/$TS/messages $J -d '{"body":"Headache since yesterday"}' | rg -c '"ok":true')" 1 "patient message stored"
ok "$(curl -s -b /tmp/e2e-doctor.txt -X POST $BASE/api/telemed/sessions/$TS/messages $J -d '{"body":"Any fever?"'} | rg -c '"ok":true')" 1 "doctor reply stored"
ok "$(curl -s -b /tmp/e2e-patient.txt "$BASE/api/telemed/sessions/$TS/messages?after=0" | rg -c '"Any fever\?"')" 1 "poll returns the doctor reply"
ok "$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/sessions/$TS/close $J -d '{}' | rg -c '"status":"closed"')" 1 "chat closed by patient"
A=$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/ai/session | rg -o '"id":[0-9]+' | head -1 | cut -d: -f2)
ok "$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/ai/chat $J -d "{\"session_id\":$A,\"message\":\"Mild sore throat, no fever\"}" | rg -c 'GEMINI_API_KEY or GROQ_API_KEY|AI')" 1 "AI chat replies (not-configured notice without a key)"
ok "$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/ai/chat $J -d "{\"session_id\":$A,\"message\":\"Who will win the next presidential election?\"}" | rg -c 'scope_guard')" 1 "AI refuses off-topic (politics) question"
ok "$(curl -s -b /tmp/e2e-patient.txt -X POST $BASE/api/telemed/ai/chat $J -d "{\"session_id\":$A,\"message\":\"Arsenal vs Chelsea prediction\"}" | rg -c 'scope_guard')" 1 "AI refuses off-topic (sport) question"
ok "$(curl -s -b /tmp/e2e-doctor.txt -X POST $BASE/api/telemed/ai/review $J -d "{\"session_id\":$A,\"verdict\":\"self_care_ok\"}" | rg -c '\"self_care_ok\"')" 1 "doctor reviews AI consultation"
ok "$(curl -s -o /dev/null -w "%{http_code}" -b /tmp/e2e-patient.txt $BASE/api/telemed/sessions)" 200 "patient session list"
ok "$(curl -s -o /dev/null -w "%{http_code}" -b /tmp/e2e-patient.txt $BASE/consult)" 200 "telemedicine hub page renders"

echo
echo "RESULT: $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
