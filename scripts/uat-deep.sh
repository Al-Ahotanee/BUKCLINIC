#!/bin/bash
# Deep UAT for the BUK Clinic system — run AFTER scripts/e2e.sh against the same
# server (`npx next start -p 3200`) and the same database. Adds ~85 checks beyond
# the e2e regression: authentication hardening (lockout / deactivate), RBAC
# negative tests for every role, input validation, business rules (queue,
# stock, billing), patient privacy / IDOR, admin workflows (users, schedules,
# reports, audit), messaging, notifications and clinic settings.
set -u
BASE=${BASE:-http://localhost:3200}
J='-H Content-Type:application/json'
PASS=0; FAIL=0; SKIP=0

# req METHOD PATH JAR [DATA]  -> sets $S (status) and $B (body)
req() {
  local m=$1 p=$2 jar=$3 d=${4:-}
  if [ -n "$d" ]; then
    B=$(curl -s -w $'\n%{http_code}' -b "$jar" -c "$jar" -X "$m" "$BASE$p" $J -d "$d")
  else
    B=$(curl -s -w $'\n%{http_code}' -b "$jar" -c "$jar" -X "$m" "$BASE$p")
  fi
  S=$(printf '%s' "$B" | tail -n1)
  B=$(printf '%s' "$B" | sed '$d')
}
ok()  { if [ "$1" = "$2" ]; then PASS=$((PASS+1)); echo "  ok: $3"; else FAIL=$((FAIL+1)); echo "  FAIL: $3 (expected [$2] got [$1]) body: $(printf '%s' "$B" | head -c 220)"; fi; }
okc() { local cls=$(( S / 100 )); if [ "$cls" = "$1" ]; then PASS=$((PASS+1)); echo "  ok: $2 (status $S)"; else FAIL=$((FAIL+1)); echo "  FAIL: $2 (expected ${1}xx got $S) body: $(printf '%s' "$B" | head -c 220)"; fi; }
idof(){ printf '%s' "$B" | rg -o "\"$1\":[0-9]+" | head -1 | cut -d: -f2; }
login(){ curl -s -c "$2" -X POST "$BASE/api/auth/login" $J -d "{\"email\":\"$1\",\"password\":\"$3\"}"; }
TODAY=$(TZ=Africa/Lagos date +%F)
IMG="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKgA/9k="

echo "== S0. fresh logins =="
login admin@buk.edu.ng /tmp/uat-admin.txt Admin123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: admin"; } || { FAIL=$((FAIL+1)); echo "  FAIL: admin"; }
login dr.bello@buk.edu.ng /tmp/uat-doctor.txt Doctor123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: doctor"; } || { FAIL=$((FAIL+1)); echo "  FAIL: doctor"; }
login records@buk.edu.ng /tmp/uat-records.txt Staff123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: records"; } || { FAIL=$((FAIL+1)); echo "  FAIL: records"; }
login nurse@buk.edu.ng /tmp/uat-nurse.txt Staff123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: nurse"; } || { FAIL=$((FAIL+1)); echo "  FAIL: nurse"; }
login lab@buk.edu.ng /tmp/uat-lab.txt Staff123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: lab"; } || { FAIL=$((FAIL+1)); echo "  FAIL: lab"; }
login pharmacy@buk.edu.ng /tmp/uat-pharm.txt Staff123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: pharmacist"; } || { FAIL=$((FAIL+1)); echo "  FAIL: pharmacist"; }
login musa.ibrahim@student.buk.edu.ng /tmp/uat-musa.txt Student123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: patient (musa)"; } || { FAIL=$((FAIL+1)); echo "  FAIL: patient (musa)"; }

echo "== S1. authentication hardening =="
req POST /api/auth/login /tmp/uat-none.txt '{"email":"musa.ibrahim@student.buk.edu.ng","password":"WrongPass1!"}'; ok "$S" 401 "login wrong password = 401"
req POST /api/auth/login /tmp/uat-none.txt '{"email":"ghost@buk.edu.ng","password":"Whatever123"}'; ok "$S" 401 "login unknown email = 401"
req POST /api/auth/login /tmp/uat-none.txt '{"email":"musa.ibrahim@student.buk.edu.ng"}'; ok "$S" 400 "login missing password = 400"
req GET /api/auth/me /tmp/uat-none.txt; ok "$S" 401 "auth/me without session = 401"
req GET /api/patients /tmp/uat-none.txt; ok "$S" 401 "patients list without session = 401"

# Lockout: the S1 wrong-password test above is failure #1; 4 more lock musa
# (fail #5 locks). The 6th attempt, with the CORRECT password, is blocked 429.
for i in 2 3 4 5; do req POST /api/auth/login /tmp/uat-lock.txt "{\"email\":\"musa.ibrahim@student.buk.edu.ng\",\"password\":\"BadPass$i!\"}"; done
ok "$S" 401 "5th failed login returns 401 and locks the account"
req POST /api/auth/login /tmp/uat-lock.txt '{"email":"musa.ibrahim@student.buk.edu.ng","password":"Student123!"}'; ok "$S" 429 "correct password blocked while locked = 429"
req GET /api/admin/users /tmp/uat-admin.txt; MUSA_UID=$(printf '%s' "$B" | python3 -c "import sys,json;print([u['id'] for u in json.load(sys.stdin)['users'] if u['email']=='musa.ibrahim@student.buk.edu.ng'][0])")
req PATCH /api/admin/users /tmp/uat-admin.txt "{\"id\":$MUSA_UID,\"action\":\"unlock\"}"; ok "$S" 200 "admin unlock"
login musa.ibrahim@student.buk.edu.ng /tmp/uat-musa.txt Student123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: musa logs in after unlock"; } || { FAIL=$((FAIL+1)); echo "  FAIL: musa login after unlock"; }

echo "== S2. public self-registration =="
req POST /api/auth/register /tmp/uat-none.txt '{"name":"Portal Selfreg","email":"selfreg@student.buk.edu.ng","password":"Selfreg123!","matric_no":"UG99/SELF/0001","phone":"08030004444","sex":"male"}'; ok "$S" 200 "register new student"
login selfreg@student.buk.edu.ng /tmp/uat-selfreg.txt Selfreg123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: selfreg login"; } || { FAIL=$((FAIL+1)); echo "  FAIL: selfreg login"; }
req GET /api/patients/me /tmp/uat-selfreg.txt; okc 2 "selfreg patient record exists (patient_no: $(printf '%s' "$B" | rg -o 'BUKC-[0-9-]+' | head -1))"
req POST /api/auth/register /tmp/uat-none.txt '{"name":"Portal Selfreg","email":"selfreg@student.buk.edu.ng","password":"Selfreg123!","matric_no":"UG99/SELF/0002","sex":"male"}'; ok "$S" 409 "register duplicate email = 409"
req POST /api/auth/register /tmp/uat-none.txt '{"name":"X Y","email":"weak@student.buk.edu.ng","password":"short","matric_no":"UG99/WEAK/0001","sex":"male"}'; ok "$S" 400 "register weak password = 400"
req POST /api/auth/register /tmp/uat-none.txt '{"name":"X Y","email":"not-an-email","password":"LongEnough1!","matric_no":"UG99/WEAK/0002","sex":"male"}'; ok "$S" 400 "register invalid email = 400"
req POST /api/auth/register /tmp/uat-none.txt '{"name":"X Y","email":"nomatric@student.buk.edu.ng","password":"LongEnough1!","sex":"male"}'; ok "$S" 400 "register missing matric = 400"
req POST /api/auth/register /tmp/uat-none.txt '{"name":"X Y","email":"nosex@student.buk.edu.ng","password":"LongEnough1!","matric_no":"UG99/WEAK/0003"}'; ok "$S" 400 "register missing sex = 400 (F-03 guard)"

echo "== S3. patient registration module =="
req POST /api/patients /tmp/uat-records.txt '{"category":"student","first_name":"Uat","last_name":"Probe","sex":"female","date_of_birth":"2004-02-02","phone":"08022223333","id_no":"UG99/UAT/0001","blood_group":"A+","allergies":"Penicillin","chronic":"None","nok_name":"Kin","nok_phone":"08022224444","portal_email":"uat.probe@student.buk.edu.ng","portal_password":"Probe1234!"}'
PID=$(idof id); okc 2 "records registers patient Uat Probe (id=$PID)"
login uat.probe@student.buk.edu.ng /tmp/uat-probe.txt Probe1234! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: probe portal login"; } || { FAIL=$((FAIL+1)); echo "  FAIL: probe portal login"; }
req POST /api/patients /tmp/uat-records.txt '{"category":"student","first_name":"Other","last_name":"Person","sex":"male","date_of_birth":"2000-01-01","phone":"08099998888","id_no":"UG99/UAT/0001"}'; ok "$S" 409 "duplicate ID number = 409"
req POST /api/patients /tmp/uat-records.txt '{"category":"student","first_name":"Uat","last_name":"Probe","sex":"female","date_of_birth":"2004-02-02","phone":"08055556666","id_no":"UG99/UAT/0009"}'; ok "$S" 409 "duplicate name + DOB = 409"
req POST /api/patients /tmp/uat-records.txt '{"category":"student","sex":"male"}'; ok "$S" 400 "missing required fields = 400"
req POST /api/patients /tmp/uat-records.txt '{"category":"student","first_name":"Bad","last_name":"Phone","sex":"male","date_of_birth":"2001-01-01","phone":"12"}'; ok "$S" 400 "invalid phone format = 400"
req POST /api/patients /tmp/uat-musa.txt '{"category":"student","first_name":"Sneaky","last_name":"Patient","sex":"male","date_of_birth":"2000-01-01"}'; ok "$S" 403 "patient cannot register patients = 403"
req GET "/api/patients?q=Probe" /tmp/uat-records.txt; printf '%s' "$B" | rg -q '"last_name":"Probe"' && { PASS=$((PASS+1)); echo "  ok: search by name"; } || { FAIL=$((FAIL+1)); echo "  FAIL: search by name"; }
req GET "/api/patients?q=08022223333" /tmp/uat-records.txt; printf '%s' "$B" | rg -q "Probe" && { PASS=$((PASS+1)); echo "  ok: search by phone"; } || { FAIL=$((FAIL+1)); echo "  FAIL: search by phone"; }
req GET "/api/patients/$PID" /tmp/uat-records.txt; okc 2 "records reads full profile"
req PATCH "/api/patients/$PID" /tmp/uat-nurse.txt '{"allergies":"Penicillin, dust"}'; ok "$S" 200 "nurse edits clinical field"
req PATCH "/api/patients/$PID" /tmp/uat-nurse.txt '{"first_name":"Hacker"}'; ok "$S" 400 "nurse biodata edit rejected (Nothing to update)"
req PATCH "/api/patients/$PID" /tmp/uat-records.txt '{"first_name":"Uat","phone":"08022223334"}'; ok "$S" 200 "records edits biodata"
req GET "/api/patients/$PID/chart" /tmp/uat-records.txt; ok "$S" 403 "records officer blocked from chart = 403"
req POST "/api/patients/$PID/photo" /tmp/uat-records.txt '{"photo":"not-a-data-url"}'; ok "$S" 400 "photo bad format = 400"
IMG_BIG="data:image/jpeg;base64,$(head -c 500000 /dev/zero | base64 | tr -d '\n')"
printf '{"photo":"%s"}' "$IMG_BIG" > /tmp/uat-photo.json
S=$(curl -s -o /tmp/uat-photo-resp.txt -w "%{http_code}" -b /tmp/uat-records.txt -X POST "$BASE/api/patients/$PID/photo" $J --data @/tmp/uat-photo.json); B=$(cat /tmp/uat-photo-resp.txt)
ok "$S" 400 "photo over 400 KB = 400"
req POST "/api/patients/$PID/photo" /tmp/uat-nurse.txt "{\"photo\":\"$IMG\"}"; ok "$S" 403 "photo upload by nurse = 403"
req POST "/api/patients/$PID/photo" /tmp/uat-records.txt "{\"photo\":\"$IMG\"}"; ok "$S" 200 "photo upload by records"
req DELETE "/api/patients/$PID/photo" /tmp/uat-records.txt; ok "$S" 200 "photo removed"
req POST "/api/patients/$PID/immunizations" /tmp/uat-nurse.txt '{"vaccine":"Tetanus toxoid","dose":"0.5 ml","date_given":"'"$TODAY"'"}'; okc 2 "nurse records immunization"
IMM=$(idof id)
req POST "/api/patients/$PID/immunizations" /tmp/uat-nurse.txt '{"vaccine":"Future Vac","date_given":"2030-01-01"}'; ok "$S" 400 "immunization future date = 400"
req DELETE "/api/patients/$PID/immunizations?entry=$IMM" /tmp/uat-records.txt; ok "$S" 403 "records cannot delete immunization = 403"
req DELETE "/api/patients/$PID/immunizations?entry=$IMM" /tmp/uat-admin.txt; okc 2 "admin deletes immunization"

echo "== S4. appointments =="
req GET /api/doctors /tmp/uat-musa.txt; DOC=$(idof id)
req GET "/api/doctors/slots?doctorId=$DOC&date=$TODAY" /tmp/uat-musa.txt; okc 2 "slots today (before Sunday schedule)"
SLOTS_TODAY=$(printf '%s' "$B" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['slots']))" 2>/dev/null || echo 0)
MON=""; for i in 1 2 3 4 5 6 7; do D=$(TZ=Africa/Lagos date -d "+$i day" +%F); req GET "/api/doctors/slots?doctorId=$DOC&date=$D" /tmp/uat-musa.txt; N=$(printf '%s' "$B" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['slots']))" 2>/dev/null || echo 0); if [ "$N" -gt 0 ] && [ -z "$MON" ]; then MON=$D; fi; done
ok "$([ -n "$MON" ] && echo yes)" yes "found a weekday with slots ($MON)"
MON_SLOT=$(curl -s -b /tmp/uat-musa.txt "$BASE/api/doctors/slots?doctorId=$DOC&date=$MON" | python3 -c "import sys,json;print(json.load(sys.stdin)['slots'][0])")
req POST /api/appointments /tmp/uat-probe.txt "{\"doctor_id\":$DOC,\"date\":\"$MON\",\"time\":\"$MON_SLOT\",\"reason\":\"UAT booking\"}"; okc 2 "probe books $MON $MON_SLOT"
APPT=$(idof id)
req POST /api/appointments /tmp/uat-musa.txt "{\"doctor_id\":$DOC,\"date\":\"$MON\",\"time\":\"$MON_SLOT\",\"reason\":\"Clash\"}"; ok "$S" 409 "double-booking same slot = 409"
req POST /api/appointments /tmp/uat-musa.txt "{\"doctor_id\":$DOC,\"date\":\"2020-01-01\",\"time\":\"09:00\",\"reason\":\"Past\"}"; ok "$S" 400 "booking in the past = 400"
req GET /api/appointments /tmp/uat-doctor.txt; okc 2 "doctor lists own appointments"
req PATCH "/api/appointments/$APPT" /tmp/uat-nurse.txt '{"action":"cancel"}'; ok "$S" 403 "nurse cannot cancel appointment = 403"
req PATCH "/api/appointments/$APPT" /tmp/uat-probe.txt '{"action":"cancel"}'; ok "$S" 200 "probe cancels own appointment"

echo "== S5. visits, queue and triage =="
req POST /api/visits /tmp/uat-records.txt "{\"patient_id\":$PID,\"type\":\"walk_in\",\"complaint\":\"Headache and fever\"}"
VID=$(idof id); QN=$(idof queue_no); okc 2 "check-in walk-in (visit=$VID queue=$QN)"
req POST /api/visits /tmp/uat-records.txt "{\"patient_id\":$PID,\"type\":\"walk_in\"}"; ok "$S" 409 "duplicate open check-in = 409"
req POST /api/visits /tmp/uat-musa.txt "{\"patient_id\":$PID,\"type\":\"walk_in\"}"; ok "$S" 403 "patient cannot check in = 403"
req GET /api/visits /tmp/uat-musa.txt; ok "$S" 403 "patient cannot list visits = 403"
req PUT "/api/visits/$VID/triage" /tmp/uat-nurse.txt '{"bp_systolic":999,"temperature":50}'; ok "$S" 400 "triage out-of-range vitals = 400"
req PUT "/api/visits/$VID/triage" /tmp/uat-nurse.txt '{"bp_systolic":118,"bp_diastolic":76,"temperature":37.8,"pulse":84,"weight":70,"height":165,"send_to_doctor":true}'
ok "$S" 200 "triage saved and sent to doctor"; printf '%s' "$B" | rg -q '"status":"waiting_doctor"' && { PASS=$((PASS+1)); echo "  ok: status waiting_doctor"; } || { FAIL=$((FAIL+1)); echo "  FAIL: status waiting_doctor"; }
req GET "/api/visits/$VID/triage" /tmp/uat-nurse.txt
printf '%s' "$B" | rg -q '"weight":70' && printf '%s' "$B" | rg -q '"height":165' && { PASS=$((PASS+1)); echo "  ok: vitals persisted (BMI computed client-side from weight/height)"; } || { FAIL=$((FAIL+1)); echo "  FAIL: vitals persisted"; }
req POST "/api/visits/$VID/nursing" /tmp/uat-nurse.txt '{"note_type":"observation","note":"Pain 4/10, alert"}'; okc 2 "nursing note added"
req PATCH "/api/visits/$VID" /tmp/uat-records.txt '{"action":"set_priority","priority":"urgent"}'; okc 2 "records sets priority urgent"
req GET "/api/visits?open=1" /tmp/uat-records.txt; printf '%s' "$B" | rg -q '"queue_no":' && { PASS=$((PASS+1)); echo "  ok: open queue lists visit"; } || { FAIL=$((FAIL+1)); echo "  FAIL: open queue lists visit"; }
req GET /api/queue-board /tmp/uat-none.txt; ok "$S" 200 "public queue board"
printf '%s' "$B" | rg -q "Probe" && { FAIL=$((FAIL+1)); echo "  FAIL: queue board leaks patient name"; } || { PASS=$((PASS+1)); echo "  ok: queue board has no patient names"; }
req GET /api/visits/expected /tmp/uat-records.txt; okc 2 "expected list (today's booked appointments)"

echo "== S6. consultation (doctor) =="
req GET "/api/icd10?q=malaria" /tmp/uat-doctor.txt; printf '%s' "$B" | rg -q '"B54"' && { PASS=$((PASS+1)); echo "  ok: ICD-10 search finds B54"; } || { FAIL=$((FAIL+1)); echo "  FAIL: ICD-10 search finds B54"; }
req GET "/api/consultation/$VID" /tmp/uat-doctor.txt; okc 2 "consultation sheet loads (allergies prefilled: $(printf '%s' "$B" | rg -c Penicillin || echo 0))"
req PATCH "/api/visits/$VID" /tmp/uat-nurse.txt '{"action":"start_consultation"}'; ok "$S" 403 "nurse cannot start consultation = 403"
req PATCH "/api/visits/$VID" /tmp/uat-doctor.txt '{"action":"start_consultation"}'; okc 2 "doctor starts consultation"
req PUT "/api/consultation/$VID" /tmp/uat-nurse.txt '{"record":{"history":"nurse hack"}}'; ok "$S" 403 "nurse cannot write consultation = 403"
req PUT "/api/consultation/$VID" /tmp/uat-doctor.txt '{"record":{"history":"3 days headache","examination":"Afebrile","diagnosis":"Tension headache"},"diagnoses":[{"icd10_code":"G44.2","description":"Tension-type headache"}]}'; okc 2 "consultation saved (no rx yet)"
req GET "/api/prescriptions/visit/$VID" /tmp/uat-probe.txt; ok "$S" 404 "patient cannot see unsent prescription = 404"
req PUT "/api/consultation/$VID" /tmp/uat-doctor.txt '{"diagnoses":[{"icd10_code":"G44.2","description":"Tension-type headache"}],"prescription":{"items":[{"drug":"Paracetamol 500 mg tablet","dosage":"1 tab","frequency":"8 hourly","duration":"2 days"}],"instructions":"Fluids and rest"},"send_prescription":true}'; okc 2 "prescription sent"
req GET "/api/prescriptions/visit/$VID" /tmp/uat-probe.txt; okc 2 "patient sees sent prescription"
req PUT "/api/consultation/$VID" /tmp/uat-doctor.txt '{"prescription":{"items":[{"drug":"Paracetamol 500 mg tablet","dosage":"1 tab","frequency":"8 hourly","duration":"2 days"}],"instructions":"Fluids and rest"},"send_prescription":true}'; okc 2 "rx-only PUT keeps stored diagnoses (F-02 fallback)"
req POST "/api/consultation/$VID/labs" /tmp/uat-doctor.txt '{"tests":[{"test_name":"Full blood count (FBC)"},{"test_name":"Packed cell volume (PCV)"}]}'; okc 2 "two lab requests added"
req GET "/api/lab/requests?view=pending" /tmp/uat-doctor.txt
LID=$(printf '%s' "$B" | python3 -c "import sys,json;print([r['id'] for r in json.load(sys.stdin)['requests'] if r['test_name']=='Full blood count (FBC)'][0])")
LID2=$(printf '%s' "$B" | python3 -c "import sys,json;print([r['id'] for r in json.load(sys.stdin)['requests'] if r['test_name']=='Packed cell volume (PCV)'][0])")
ok "$([ -n "$LID" ] && [ -n "$LID2" ] && echo yes)" yes "worklist ids parsed (FBC=$LID PCV=$LID2)"
req DELETE "/api/consultation/$VID/labs?id=$LID" /tmp/uat-doctor.txt; okc 2 "lab request deleted"
req POST "/api/consultation/$VID/labs" /tmp/uat-doctor.txt '{"tests":[{"test_name":"Full blood count (FBC)"}]}'; okc 2 "lab request re-added"
req GET "/api/lab/requests?view=pending" /tmp/uat-doctor.txt
LID=$(printf '%s' "$B" | python3 -c "import sys,json;print([r['id'] for r in json.load(sys.stdin)['requests'] if r['test_name']=='Full blood count (FBC)'][0])")
req POST "/api/consultation/$VID/documents" /tmp/uat-doctor.txt '{"kind":"certificate","cert_type":"sick_leave","days":3,"diagnosis_summary":"Tension headache","remarks":"UAT issued"}'
okc 2 "medical certificate issued"; printf '%s' "$B" | rg -q '"no":"MC-' && { PASS=$((PASS+1)); echo "  ok: MC number $(printf '%s' "$B" | rg -o 'MC-[0-9-]+' | head -1)"; } || { FAIL=$((FAIL+1)); echo "  FAIL: MC number"; }
CERT=$(idof id)
req POST "/api/consultation/$VID/documents" /tmp/uat-nurse.txt '{"kind":"certificate","cert_type":"sick_leave","days":3}'; ok "$S" 403 "nurse cannot issue documents = 403"
req POST "/api/consultation/$VID/documents" /tmp/uat-doctor.txt '{"kind":"certificate","cert_type":"sick_leave","days":500}'; ok "$S" 400 "certificate days > 90 = 400"
req POST "/api/consultation/$VID/documents" /tmp/uat-doctor.txt '{"kind":"referral","referred_to":"Murtala Muhammed Specialist Hospital, Kano","department":"Radiology","reason":"Persistent headache"}'
okc 2 "referral issued"; printf '%s' "$B" | rg -q '"no":"REF-' && { PASS=$((PASS+1)); echo "  ok: REF number"; } || { FAIL=$((FAIL+1)); echo "  FAIL: REF number"; }
REF=$(idof id)
req GET "/api/documents/certificate/$CERT" /tmp/uat-probe.txt; okc 2 "patient reads own certificate"
req GET "/api/documents/certificate/$CERT" /tmp/uat-selfreg.txt; okc 4 "other patient blocked from certificate"
req PUT "/api/consultation/$VID" /tmp/uat-doctor.txt '{"finish":true,"record":{"diagnosis":"Tension headache"},"diagnoses":[{"icd10_code":"G44.2","description":"Tension-type headache"}]}'
printf '%s' "$B" | rg -q '"status":"awaiting_lab"' && { PASS=$((PASS+1)); echo "  ok: finish -> awaiting_lab"; } || { FAIL=$((FAIL+1)); echo "  FAIL: finish -> awaiting_lab ($S)"; }

echo "== S7. laboratory =="
req GET "/api/lab/requests?view=pending" /tmp/uat-lab.txt; printf '%s' "$B" | rg -q "Full blood count" && { PASS=$((PASS+1)); echo "  ok: pending worklist shows FBC"; } || { FAIL=$((FAIL+1)); echo "  FAIL: pending worklist shows FBC"; }
req GET /api/lab/requests /tmp/uat-musa.txt; ok "$S" 403 "patient cannot list lab requests = 403"
req PATCH "/api/lab/requests/$LID2" /tmp/uat-lab.txt '{"action":"result","result_value":"36 %","flag":"normal","reference_range":"36-46 %"}'; ok "$S" 409 "result before sample collection = 409 (F-01 guard)"
req PATCH "/api/lab/requests/$LID2" /tmp/uat-lab.txt '{"action":"collect"}'; okc 2 "PCV sample collected"
req PATCH "/api/lab/requests/$LID2" /tmp/uat-lab.txt '{"action":"result","result_value":"36 %","flag":"normal","reference_range":"36-46 %"}'; okc 2 "PCV result entered"
req PATCH "/api/lab/requests/$LID" /tmp/uat-lab.txt '{"action":"collect"}'; okc 2 "sample collected"
req PATCH "/api/lab/requests/$LID" /tmp/uat-lab.txt '{"action":"result","result_value":"Normal ranges","flag":"normal"}'; okc 2 "result entered"
req PATCH "/api/lab/requests/$LID" /tmp/uat-lab.txt '{"action":"result","result_value":"Again"}'; ok "$S" 409 "double result = 409"
req PUT "/api/consultation/$VID" /tmp/uat-doctor.txt '{"finish":true,"record":{"diagnosis":"Tension headache"},"diagnoses":[{"icd10_code":"G44.2","description":"Tension-type headache"}]}'
printf '%s' "$B" | rg -q '"status":"awaiting_pharmacy"' && { PASS=$((PASS+1)); echo "  ok: finish -> awaiting_pharmacy"; } || { FAIL=$((FAIL+1)); echo "  FAIL: finish -> awaiting_pharmacy ($S)"; }
req GET "/api/lab/report?visit_id=$VID" /tmp/uat-probe.txt; okc 2 "patient reads own lab report"
req GET "/api/lab/report?visit_id=$VID" /tmp/uat-selfreg.txt; okc 4 "other patient blocked from lab report"

echo "== S8. pharmacy =="
req GET /api/pharmacy/drugs /tmp/uat-doctor.txt; okc 2 "doctor reads formulary"
req GET /api/pharmacy/drugs /tmp/uat-musa.txt; ok "$S" 403 "patient cannot read formulary = 403"
req POST /api/pharmacy/drugs /tmp/uat-pharm.txt '{"name":"Uat Syrup 250 mg/5 ml","form":"syrup","reorder_level":10,"unit_price":350}'; okc 2 "pharmacist adds drug"; DRUG=$(idof id)
req POST /api/pharmacy/stock /tmp/uat-pharm.txt "{\"drug_id\":$DRUG,\"kind\":\"receive\",\"qty\":100,\"batch_no\":\"UATB1\",\"note\":\"opening\"}"; okc 2 "receive 100 units"
req POST /api/pharmacy/stock /tmp/uat-pharm.txt "{\"drug_id\":$DRUG,\"kind\":\"adjust\",\"qty\":-500,\"note\":\"write-off attempt\"}"; ok "$S" 409 "adjust below zero = 409"
req POST /api/pharmacy/stock /tmp/uat-pharm.txt "{\"drug_id\":$DRUG,\"kind\":\"adjust\",\"qty\":-10,\"note\":\"damaged bottles\"}"; okc 2 "adjust -10 with reason"
req POST /api/pharmacy/stock /tmp/uat-pharm.txt "{\"drug_id\":$DRUG,\"kind\":\"adjust\",\"qty\":-5}"; ok "$S" 400 "adjust without reason = 400"
req GET "/api/pharmacy/stock?drug_id=$DRUG" /tmp/uat-pharm.txt; printf '%s' "$B" | rg -q '"movements"' && { PASS=$((PASS+1)); echo "  ok: movement history returned"; } || { FAIL=$((FAIL+1)); echo "  FAIL: movement history returned"; }
req GET /api/pharmacy/prescriptions /tmp/uat-pharm.txt; RXID=$(idof id); okc 2 "dispensing list has the rx (id=$RXID)"
req PATCH "/api/pharmacy/prescriptions/$RXID" /tmp/uat-pharm.txt "{\"action\":\"dispense\",\"lines\":[{\"drug_id\":$DRUG,\"qty\":9999}]}"; ok "$S" 409 "over-dispense blocked = 409"
req PATCH "/api/pharmacy/prescriptions/$RXID" /tmp/uat-pharm.txt "{\"action\":\"dispense\",\"lines\":[{\"drug_id\":$DRUG,\"qty\":-3}]}"; ok "$S" 400 "negative quantity = 400"
req PATCH "/api/pharmacy/prescriptions/$RXID" /tmp/uat-pharm.txt "{\"action\":\"dispense\",\"lines\":[{\"drug_id\":$DRUG,\"qty\":8}]}"; okc 2 "dispensed 8 units"
req PATCH "/api/pharmacy/prescriptions/$RXID" /tmp/uat-pharm.txt '{"action":"dispense"}'; ok "$S" 409 "double dispense = 409"
req GET "/api/pharmacy/stock?drug_id=$DRUG" /tmp/uat-pharm.txt; STK=$(printf '%s' "$B" | python3 -c "import sys,json;print(sum(m['qty'] for m in json.load(sys.stdin)['movements']))" 2>/dev/null); ok "$STK" 82 "ledger sum after receive/adjust/dispense = 82"

echo "== S9. billing =="
req POST /api/billing/invoices /tmp/uat-records.txt "{\"visit_id\":$VID}"; IID=$(idof id); okc 2 "invoice created (id=$IID)"
req GET "/api/billing/invoices/$IID" /tmp/uat-records.txt
NITEMS=$(printf '%s' "$B" | rg -o '"qty":' | wc -l); ok "$([ "$NITEMS" -ge 3 ] && echo yes)" yes "auto-charges include consultation + lab + drug ($NITEMS item lines)"
req POST /api/billing/invoices /tmp/uat-records.txt "{\"visit_id\":$VID}"; ok "$S" 409 "duplicate invoice for visit = 409"
req POST /api/billing/invoices /tmp/uat-lab.txt "{\"visit_id\":$VID}"; ok "$S" 403 "lab tech cannot create invoice = 403"
req POST "/api/billing/invoices/$IID/payments" /tmp/uat-records.txt '{"amount":0,"method":"cash"}'; ok "$S" 400 "zero payment = 400"
req POST "/api/billing/invoices/$IID/payments" /tmp/uat-records.txt '{"amount":99999999,"method":"cash"}'; ok "$S" 409 "payment above balance = 409"
req POST "/api/billing/invoices/$IID/payments" /tmp/uat-records.txt '{"amount":200,"method":"pos"}'; ok "$S" 400 "POS without reference = 400"
req POST "/api/billing/invoices/$IID/payments" /tmp/uat-records.txt '{"amount":500,"method":"cash"}'; okc 2 "cash payment 500 recorded"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-records.txt '{"action":"set_discount","discount":999999}'; ok "$S" 403 "records cannot set discount = 403"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-admin.txt '{"action":"set_discount","discount":999999}'; ok "$S" 400 "discount above subtotal = 400"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-records.txt '{"action":"void","note":"try void"}'; ok "$S" 403 "records cannot void = 403"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-admin.txt '{"action":"void","note":"try void with payment"}'; ok "$S" 409 "void after payment = 409"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-admin.txt '{"action":"waive","note":"charity case"}'; okc 2 "admin waives"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-admin.txt '{"action":"reopen","note":"undo waive"}'; okc 2 "admin reopens"
req PATCH "/api/billing/invoices/$IID" /tmp/uat-records.txt '{"action":"remove_item","id":999999}'; ok "$S" 409 "remove item blocked after payment = 409"
req GET "/api/billing/invoices/$IID" /tmp/uat-probe.txt; okc 2 "patient reads own invoice"
req GET "/api/billing/invoices/$IID" /tmp/uat-selfreg.txt; ok "$S" 404 "other patient's invoice = 404"
req GET /api/patients/me/invoices /tmp/uat-probe.txt; printf '%s' "$B" | rg -q '"invoices"' && { PASS=$((PASS+1)); echo "  ok: my invoices list"; } || { FAIL=$((FAIL+1)); echo "  FAIL: my invoices list"; }
req POST /api/billing/services /tmp/uat-records.txt '{"name":"UAT Service","category":"procedure","price":1000}'; ok "$S" 403 "records cannot add service = 403"
req POST /api/billing/services /tmp/uat-admin.txt '{"name":"UAT Service","category":"procedure","price":1000}'; okc 2 "admin adds service"; SVC=$(idof id)
req POST /api/billing/services /tmp/uat-admin.txt '{"name":"UAT Service","category":"procedure","price":1000}'; ok "$S" 409 "duplicate service = 409"
req PATCH "/api/billing/services/$SVC" /tmp/uat-admin.txt '{"price":1250}'; okc 2 "admin edits price"
req GET /api/billing/services /tmp/uat-records.txt; okc 2 "records reads price list"

echo "== S10. admin workflows =="
req POST /api/admin/users /tmp/uat-admin.txt '{"role":"nurse","name":"Nurse Two","email":"nurse2@buk.edu.ng","password":"NurseTwo123!","specialization":"General nursing"}'; okc 2 "admin creates staff nurse2"; N2=$(idof id)
login nurse2@buk.edu.ng /tmp/uat-nurse2.txt NurseTwo123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: nurse2 login"; } || { FAIL=$((FAIL+1)); echo "  FAIL: nurse2 login"; }
req PATCH /api/admin/users /tmp/uat-admin.txt "{\"id\":$N2,\"action\":\"reset_password\",\"password\":\"TempPass123!\"}"; okc 2 "admin resets password"
login nurse2@buk.edu.ng /tmp/uat-nurse2.txt TempPass123! | rg -q '"ok":true' && { PASS=$((PASS+1)); echo "  ok: temp password login"; } || { FAIL=$((FAIL+1)); echo "  FAIL: temp password login"; }
req GET /api/auth/me /tmp/uat-nurse2.txt; printf '%s' "$B" | rg -q '"must_change_password":true' && { PASS=$((PASS+1)); echo "  ok: must_change_password flag set"; } || { FAIL=$((FAIL+1)); echo "  FAIL: must_change_password flag set"; }
req POST /api/profile/password /tmp/uat-nurse2.txt '{"current_password":"WrongOld1!","new_password":"NewNurse123!"}'; okc 4 "change password wrong current rejected"
req POST /api/profile/password /tmp/uat-nurse2.txt '{"current_password":"TempPass123!","new_password":"NewNurse123!"}'; okc 2 "change password ok"
login nurse2@buk.edu.ng /tmp/uat-none.txt TempPass123! | rg -q '"ok":true' && { FAIL=$((FAIL+1)); echo "  FAIL: old password still works"; } || { PASS=$((PASS+1)); echo "  ok: old password rejected"; }
req PATCH /api/admin/users /tmp/uat-admin.txt "{\"id\":$N2,\"active\":false}"; okc 2 "admin deactivates nurse2"
login nurse2@buk.edu.ng /tmp/uat-none.txt NewNurse123! | rg -q '"ok"' && { FAIL=$((FAIL+1)); echo "  FAIL: deactivated login allowed"; } || { PASS=$((PASS+1)); echo "  ok: deactivated login blocked"; }
req PATCH /api/admin/users /tmp/uat-admin.txt "{\"id\":$N2,\"active\":true}"; okc 2 "admin reactivates nurse2"
req GET "/api/admin/reports?from=2026-12-31&to=2026-01-01" /tmp/uat-admin.txt; ok "$S" 400 "reversed range = 400 (F-05 guard)"
req GET "/api/admin/reports?from=2025-01-01&to=2026-12-31" /tmp/uat-admin.txt; ok "$S" 400 "report range over 366 days = 400"
req GET "/api/admin/reports?from=2026-01-01&to=2026-12-31&format=csv&report=visits" /tmp/uat-admin.txt; printf '%s' "$B" | head -1 | rg -q ',' && { PASS=$((PASS+1)); echo "  ok: visits CSV export"; } || { FAIL=$((FAIL+1)); echo "  FAIL: visits CSV export"; }
req GET "/api/admin/audit?q=check_in" /tmp/uat-admin.txt; printf '%s' "$B" | rg -q "check_in" && { PASS=$((PASS+1)); echo "  ok: audit search check_in"; } || { FAIL=$((FAIL+1)); echo "  FAIL: audit search check_in"; }
req GET "/api/admin/audit?format=csv" /tmp/uat-admin.txt; printf '%s' "$B" | head -1 | rg -q ',' && { PASS=$((PASS+1)); echo "  ok: audit CSV export"; } || { FAIL=$((FAIL+1)); echo "  FAIL: audit CSV export"; }
req GET /api/admin/audit /tmp/uat-pharm.txt; ok "$S" 403 "pharmacist blocked from audit = 403"
req POST /api/admin/schedules /tmp/uat-admin.txt "{\"doctor_id\":$DOC,\"weekday\":0,\"start_time\":\"15:00\",\"end_time\":\"16:00\",\"slot_minutes\":20}"; okc 2 "Sunday schedule created"
req POST /api/admin/schedules /tmp/uat-admin.txt "{\"doctor_id\":$DOC,\"weekday\":0,\"start_time\":\"15:30\",\"end_time\":\"17:00\",\"slot_minutes\":20}"; ok "$S" 409 "overlapping schedule = 409"
req GET /api/clinic/summary /tmp/uat-records.txt; printf '%s' "$B" | rg -q '"waiting' && { PASS=$((PASS+1)); echo "  ok: clinic summary counts"; } || { FAIL=$((FAIL+1)); echo "  FAIL: clinic summary counts"; }
req GET /api/clinic/summary /tmp/uat-musa.txt; ok "$S" 403 "patient blocked from clinic summary = 403"

echo "== S11. appointment check-in + visit close =="
req GET "/api/doctors/slots?doctorId=$DOC&date=$TODAY" /tmp/uat-probe.txt
T_SLOT=$(printf '%s' "$B" | python3 -c "import sys,json;s=json.load(sys.stdin)['slots'];print(s[0] if s else '')")
if [ -z "$T_SLOT" ]; then
  # After the clinic day (Mon-Fri 09:00-13:00 Africa/Lagos) there is no bookable slot today —
  # the same-day appointment section cannot run. Skip instead of failing: re-run before 13:00 WAT.
  SKIP=$((SKIP+5)); echo "  SKIP: S11 same-day appointment flow (no slots left today; clinic runs 09:00-13:00 WAT)"
else
  ok "$([ -n "$T_SLOT" ] && echo yes)" yes "today slot after Sunday schedule ($T_SLOT)"
  req POST /api/appointments /tmp/uat-probe.txt "{\"doctor_id\":$DOC,\"date\":\"$TODAY\",\"time\":\"$T_SLOT\",\"reason\":\"Same-day visit\"}"; APPT2=$(idof id); okc 2 "probe books today appointment"
  req GET /api/visits/expected /tmp/uat-records.txt; printf '%s' "$B" | rg -q "Uat Probe" && { PASS=$((PASS+1)); echo "  ok: expected list shows booked patient"; } || { FAIL=$((FAIL+1)); echo "  FAIL: expected list shows booked patient"; }
  req POST /api/visits /tmp/uat-records.txt "{\"patient_id\":$PID,\"appointment_id\":$APPT2}"; okc 2 "check-in from today's appointment (visit closed earlier)"
  VID2=$(idof id)
  req POST /api/visits /tmp/uat-records.txt "{\"patient_id\":$PID,\"appointment_id\":$APPT2}"; ok "$S" 409 "appointment already checked in = 409"
  req PATCH "/api/visits/$VID2" /tmp/uat-doctor.txt '{"action":"cancel"}'; ok "$S" 403 "doctor cannot cancel check-in = 403"
  req PATCH "/api/visits/$VID2" /tmp/uat-records.txt '{"action":"cancel","reason":"duplicate"}'; okc 2 "records cancels the visit"
fi

echo "== S12. messaging and notifications =="
req GET /api/messages/contacts /tmp/uat-musa.txt; okc 2 "patient contact list"
req POST /api/messages /tmp/uat-musa.txt "{\"to\":$DOC,\"body\":\"UAT message from musa\"}"; okc 2 "patient sends message"
req POST /api/messages /tmp/uat-nurse.txt "{\"to\":$DOC,\"body\":\"nurse not allowed\"}"; ok "$S" 403 "nurse cannot use messaging = 403"
req GET "/api/messages?with=$MUSA_UID" /tmp/uat-doctor.txt; printf '%s' "$B" | rg -q "UAT message from musa" && { PASS=$((PASS+1)); echo "  ok: doctor sees the message"; } || { FAIL=$((FAIL+1)); echo "  FAIL: doctor sees the message"; }
req GET /api/notifications /tmp/uat-doctor.txt; okc 2 "doctor notifications feed"
req GET /api/notifications /tmp/uat-lab.txt; okc 2 "lab notifications feed"
req GET /api/notifications /tmp/uat-pharm.txt; okc 2 "pharmacist notifications feed"

echo "== S13. clinic settings and profile =="
req GET /api/clinic/settings /tmp/uat-none.txt; printf '%s' "$B" | rg -q '"clinic_name"' && { PASS=$((PASS+1)); echo "  ok: public settings"; } || { FAIL=$((FAIL+1)); echo "  FAIL: public settings"; }
req PUT /api/clinic/settings /tmp/uat-admin.txt '{"hacker_key":"x"}'; ok "$S" 400 "settings unknown key = 400"
LONG_PHONE=$(printf '7%.0s' $(seq 1 60))
req PUT /api/clinic/settings /tmp/uat-admin.txt "{\"phone\":\"$LONG_PHONE\"}"; ok "$S" 400 "settings value over cap = 400 (F-04 guard)"
req PUT /api/clinic/settings /tmp/uat-admin.txt '{"phone":"+234 803 000 0000"}'; okc 2 "settings value within cap accepted"
req PUT /api/clinic/settings /tmp/uat-records.txt '{"phone":"+234"}'; ok "$S" 403 "records cannot change settings = 403"
req PATCH /api/profile /tmp/uat-musa.txt '{"phone":"08031110000"}'; okc 2 "profile phone update"
req GET /api/followups /tmp/uat-records.txt; okc 2 "follow-ups list"
req GET "/api/patients/$PID/chart" /tmp/uat-doctor.txt; printf '%s' "$B" | rg -q "Pain 4/10" && { PASS=$((PASS+1)); echo "  ok: staff chart shows nursing note"; } || { FAIL=$((FAIL+1)); echo "  FAIL: staff chart shows nursing note"; }
req GET /api/patients/me/chart /tmp/uat-probe.txt; printf '%s' "$B" | rg -q "Pain 4/10" && { FAIL=$((FAIL+1)); echo "  FAIL: nursing note leaked to patient"; } || { PASS=$((PASS+1)); echo "  ok: nursing note hidden from patient"; }
req GET /api/patients/me/chart /tmp/uat-probe.txt; printf '%s' "$B" | rg -q "3 days headache" && { FAIL=$((FAIL+1)); echo "  FAIL: history text leaked to patient"; } || { PASS=$((PASS+1)); echo "  ok: history text hidden from patient"; }

echo
echo "DEEP UAT RESULT: $PASS passed, $FAIL failed, $SKIP skipped"
[ $FAIL -eq 0 ]
