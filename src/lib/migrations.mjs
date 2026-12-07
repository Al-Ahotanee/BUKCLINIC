// Versioned, idempotent database migrations for the BUK Clinic system.
// Run automatically by src/lib/db.ts on the first query of each server instance (Neon or embedded PGlite).
// RULES: never edit an applied migration; add a new one at the end. Every statement must be safe to run twice.
// Each statement is sent on its own (the Neon HTTP driver runs one statement per request).

export const ROLES_SQL_LIST = "'patient','doctor','nurse','records','lab','pharmacist','admin'";

// Creates a patients row for every patient-portal user that has none (used by migration 003 and by the demo seed).
export const BACKFILL_PATIENTS_SQL = `
  INSERT INTO patients (user_id, category, first_name, last_name, phone, email, id_no)
  SELECT u.id,
         CASE WHEN u.matric_no IS NOT NULL AND u.matric_no <> '' THEN 'student' ELSE 'other' END,
         COALESCE(NULLIF(split_part(trim(u.name), ' ', 1), ''), u.name),
         COALESCE(NULLIF(trim(substr(trim(u.name), length(split_part(trim(u.name), ' ', 1)) + 1)), ''), '-'),
         u.phone, u.email, u.matric_no
  FROM users u
  WHERE u.role = 'patient' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.user_id = u.id)`;

const ICD10 = [
  ["A01.0", "Typhoid fever", "Infectious"], ["A06.9", "Amoebiasis, unspecified", "Infectious"],
  ["A09", "Infectious gastroenteritis and colitis", "Infectious"], ["A15.9", "Respiratory tuberculosis", "Infectious"],
  ["A39.0", "Meningococcal meningitis", "Infectious"], ["B15.9", "Hepatitis A", "Infectious"], ["B16.9", "Acute hepatitis B", "Infectious"],
  ["B35.9", "Dermatophytosis (tinea), unspecified", "Infectious"], ["B37.9", "Candidiasis, unspecified", "Infectious"],
  ["B50.9", "Plasmodium falciparum malaria, unspecified", "Infectious"], ["B54", "Unspecified malaria", "Infectious"],
  ["B82.9", "Intestinal parasitism, unspecified", "Infectious"], ["B86", "Scabies", "Infectious"],
  ["D50.9", "Iron deficiency anaemia, unspecified", "Blood"], ["D57.1", "Sickle-cell disease without crisis", "Blood"],
  ["E11.9", "Type 2 diabetes mellitus without complications", "Endocrine"], ["E66.9", "Obesity, unspecified", "Endocrine"],
  ["F32.9", "Depressive episode, unspecified", "Mental health"], ["F41.9", "Anxiety disorder, unspecified", "Mental health"],
  ["G03.9", "Meningitis, unspecified", "Nervous system"], ["G43.9", "Migraine, unspecified", "Nervous system"], ["G47.0", "Insomnia", "Nervous system"],
  ["H10.9", "Conjunctivitis, unspecified", "Eye and ear"], ["H66.9", "Otitis media, unspecified", "Eye and ear"],
  ["I10", "Essential (primary) hypertension", "Circulatory"],
  ["J00", "Acute nasopharyngitis (common cold)", "Respiratory"], ["J01.9", "Acute sinusitis, unspecified", "Respiratory"],
  ["J02.9", "Acute pharyngitis, unspecified", "Respiratory"], ["J03.9", "Acute tonsillitis, unspecified", "Respiratory"],
  ["J06.9", "Acute upper respiratory infection, unspecified", "Respiratory"], ["J18.9", "Pneumonia, unspecified", "Respiratory"],
  ["J20.9", "Acute bronchitis, unspecified", "Respiratory"], ["J30.4", "Allergic rhinitis, unspecified", "Respiratory"], ["J45.9", "Asthma, unspecified", "Respiratory"],
  ["K02.9", "Dental caries, unspecified", "Digestive"], ["K04.7", "Periapical abscess without sinus", "Digestive"],
  ["K27.9", "Peptic ulcer, unspecified", "Digestive"], ["K29.7", "Gastritis, unspecified", "Digestive"],
  ["K30", "Functional dyspepsia", "Digestive"], ["K59.0", "Constipation", "Digestive"],
  ["L02.9", "Cutaneous abscess, furuncle and carbuncle", "Skin"], ["L20.9", "Atopic dermatitis, unspecified", "Skin"],
  ["L30.9", "Dermatitis, unspecified", "Skin"], ["L70.0", "Acne vulgaris", "Skin"],
  ["M25.5", "Pain in joint", "Musculoskeletal"], ["M54.5", "Low back pain", "Musculoskeletal"], ["M79.1", "Myalgia", "Musculoskeletal"],
  ["N20.0", "Calculus of kidney", "Genitourinary"], ["N39.0", "Urinary tract infection, site not specified", "Genitourinary"],
  ["N76.0", "Acute vaginitis", "Genitourinary"], ["N94.6", "Dysmenorrhoea, unspecified", "Genitourinary"],
  ["R05", "Cough", "Symptoms"], ["R10.4", "Abdominal pain, unspecified", "Symptoms"], ["R11", "Nausea and vomiting", "Symptoms"],
  ["R42", "Dizziness and giddiness", "Symptoms"], ["R50.9", "Fever, unspecified", "Symptoms"], ["R51", "Headache", "Symptoms"], ["R53", "Malaise and fatigue", "Symptoms"],
  ["S01.9", "Open wound of head, unspecified", "Injury"], ["S61.9", "Open wound of wrist and hand, unspecified", "Injury"],
  ["S93.4", "Sprain of ankle", "Injury"], ["T14.9", "Injury, unspecified", "Injury"], ["T78.4", "Allergy, unspecified", "Injury"],
  ["Z00.0", "General medical examination", "Health services"], ["Z23", "Need for immunisation", "Health services"],
  ["Z30.0", "Contraceptive counselling and advice", "Health services"], ["Z32.0", "Pregnancy test", "Health services"],
];
const esc = (s) => String(s).replace(/'/g, "''");
const ICD10_INSERT = `INSERT INTO icd10_codes (code, description, category) VALUES ${ICD10.map(([c, d, g]) => `('${esc(c)}','${esc(d)}','${esc(g)}')`).join(",")} ON CONFLICT (code) DO NOTHING`;

const DRUGS = [
  ["Paracetamol 500 mg tablet", "tablet", 200], ["Paracetamol 120 mg/5 ml syrup", "syrup", 20], ["Ibuprofen 400 mg tablet", "tablet", 100],
  ["Diclofenac 50 mg tablet", "tablet", 100], ["Diclofenac 75 mg/3 ml injection", "injection", 20], ["Aspirin 75 mg tablet", "tablet", 60],
  ["Amoxicillin 500 mg capsule", "capsule", 150], ["Amoxicillin 125 mg/5 ml suspension", "syrup", 20], ["Amoxicillin-clavulanate 625 mg tablet", "tablet", 60],
  ["Ciprofloxacin 500 mg tablet", "tablet", 80], ["Metronidazole 400 mg tablet", "tablet", 100], ["Azithromycin 500 mg tablet", "tablet", 40],
  ["Ceftriaxone 1 g injection", "injection", 20], ["Cotrimoxazole 480 mg tablet", "tablet", 80], ["Doxycycline 100 mg capsule", "capsule", 60],
  ["Artemether-lumefantrine 80/480 mg tablet", "tablet", 60], ["Artesunate 60 mg injection", "injection", 20], ["Chloroquine 250 mg tablet", "tablet", 40],
  ["Cetirizine 10 mg tablet", "tablet", 80], ["Chlorpheniramine 4 mg tablet", "tablet", 100], ["Loratadine 10 mg tablet", "tablet", 60],
  ["Omeprazole 20 mg capsule", "capsule", 80], ["Magnesium trisilicate tablet", "tablet", 100], ["Ranitidine 150 mg tablet", "tablet", 60],
  ["Oral rehydration salts sachet", "sachet", 100], ["Zinc sulphate 20 mg tablet", "tablet", 60], ["Loperamide 2 mg capsule", "capsule", 40],
  ["Salbutamol 4 mg tablet", "tablet", 40], ["Salbutamol inhaler 100 mcg", "inhaler", 10], ["Prednisolone 5 mg tablet", "tablet", 60],
  ["Amlodipine 5 mg tablet", "tablet", 60], ["Lisinopril 10 mg tablet", "tablet", 60], ["Metformin 500 mg tablet", "tablet", 100],
  ["Glibenclamide 5 mg tablet", "tablet", 60], ["Ferrous sulphate 200 mg tablet", "tablet", 100], ["Folic acid 5 mg tablet", "tablet", 100],
  ["Vitamin C 100 mg tablet", "tablet", 100], ["Multivitamin tablet", "tablet", 100], ["Benzyl benzoate lotion", "lotion", 10],
  ["Hydrocortisone 1% cream", "cream", 10], ["Clotrimazole 1% cream", "cream", 10], ["Gentian violet paint", "paint", 5],
  ["Chloramphenicol 0.5% eye drops", "drops", 10], ["Tetracycline 1% eye ointment", "ointment", 10], ["Normal saline 0.9% infusion 500 ml", "infusion", 20],
  ["Dextrose 5% infusion 500 ml", "infusion", 20], ["Tetanus toxoid injection", "injection", 10],
];
const DRUG_INSERT = `INSERT INTO drugs (name, form, reorder_level) VALUES ${DRUGS.map(([n, f, r]) => `('${esc(n)}','${esc(f)}',${r})`).join(",")} ON CONFLICT (name) DO NOTHING`;

// Placeholder price list (Naira). The administrator edits these in Billing > Price list; they are NOT official BUK tariffs.
const SERVICES = [
  ["Consultation", "consultation", 1000], ["Follow-up consultation", "consultation", 500], ["Emergency consultation", "consultation", 2000],
  ["Medical certificate", "document", 1500], ["Dressing / wound care", "procedure", 1000], ["Injection administration", "procedure", 300],
  ["Full blood count (FBC)", "lab", 2500], ["Packed cell volume (PCV)", "lab", 500], ["ESR", "lab", 800], ["Blood group & Rh", "lab", 1000], ["Genotype", "lab", 1500],
  ["Malaria parasite (MP) test", "lab", 700], ["Widal test", "lab", 1500], ["Urinalysis", "lab", 700], ["Urine microscopy, culture & sensitivity", "lab", 3000],
  ["Stool microscopy", "lab", 800], ["HIV screening", "lab", 1000], ["Hepatitis B surface antigen", "lab", 1500],
  ["Fasting blood sugar", "lab", 800], ["Random blood sugar", "lab", 700], ["Urea, electrolytes & creatinine", "lab", 4000], ["Liver function tests", "lab", 4500], ["Lipid profile", "lab", 4500],
  ["Pregnancy test (urine)", "lab", 500], ["Sputum AFB", "lab", 1500], ["Chest X-ray", "lab", 5000], ["Abdominal ultrasound", "lab", 6000],
];
const SERVICE_INSERT = `INSERT INTO services (name, category, price) VALUES ${SERVICES.map(([n, c, p]) => `('${esc(n)}','${esc(c)}',${p})`).join(",")} ON CONFLICT (name) DO NOTHING`;

export const MIGRATIONS = [
  {
    id: "001_baseline",
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL, matric_no TEXT, phone TEXT, specialization TEXT,
        active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS schedules (
        id SERIAL PRIMARY KEY, doctor_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        weekday INT NOT NULL CHECK (weekday BETWEEN 0 AND 6), start_time TIME NOT NULL, end_time TIME NOT NULL,
        slot_minutes INT NOT NULL DEFAULT 20 CHECK (slot_minutes BETWEEN 5 AND 120), CHECK (end_time > start_time))`,
      `CREATE TABLE IF NOT EXISTS appointments (
        id SERIAL PRIMARY KEY, student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        doctor_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, appt_date DATE NOT NULL, appt_time TIME NOT NULL,
        reason TEXT, status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','completed','cancelled')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_slot ON appointments (doctor_id, appt_date, appt_time) WHERE status = 'booked'`,
      `CREATE INDEX IF NOT EXISTS idx_appt_student ON appointments (student_id, appt_date)`,
      `CREATE INDEX IF NOT EXISTS idx_appt_doctor ON appointments (doctor_id, appt_date)`,
      `ALTER TABLE appointments ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'in_person'`,
      `ALTER TABLE appointments ADD COLUMN IF NOT EXISTS room TEXT`,
      `CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY, sender_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        receiver_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), read_at TIMESTAMPTZ)`,
      `CREATE INDEX IF NOT EXISTS idx_msg_pair ON messages (sender_id, receiver_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS consultation_records (
        id SERIAL PRIMARY KEY, appointment_id INT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
        doctor_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        chief_complaint TEXT, history TEXT, allergies TEXT, bp TEXT, temperature TEXT, pulse TEXT, weight TEXT,
        examination TEXT, diagnosis TEXT, treatment_plan TEXT, advice TEXT, follow_up_date DATE, private_notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS prescriptions (
        id SERIAL PRIMARY KEY, appointment_id INT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
        rx_no TEXT NOT NULL, items JSONB NOT NULL DEFAULT '[]', instructions TEXT, sent_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
    ],
  },
  {
    id: "002_roles",
    // Portal role 'student' becomes 'patient'; adds staff roles. Drop the old check first, then update, then add the new one.
    statements: [
      `ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check`,
      `UPDATE users SET role = 'patient' WHERE role = 'student'`,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_v2') THEN
         ALTER TABLE users ADD CONSTRAINT users_role_v2 CHECK (role IN (${ROLES_SQL_LIST})); END IF; END $$`,
    ],
  },
  {
    id: "003_clinic_core",
    statements: [
      `CREATE SEQUENCE IF NOT EXISTS patient_no_seq START 1`,
      `CREATE TABLE IF NOT EXISTS patients (
        id SERIAL PRIMARY KEY,
        patient_no TEXT NOT NULL UNIQUE DEFAULT ('BUKC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('patient_no_seq')::text, 5, '0')),
        user_id INT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
        category TEXT NOT NULL DEFAULT 'student' CHECK (category IN ('student','staff','dependant','other')),
        first_name TEXT NOT NULL, last_name TEXT NOT NULL, other_names TEXT,
        sex TEXT CHECK (sex IN ('male','female')), date_of_birth DATE, marital_status TEXT,
        phone TEXT, email TEXT, address TEXT, state_of_origin TEXT, nationality TEXT DEFAULT 'Nigerian', occupation TEXT,
        id_no TEXT, faculty TEXT, department TEXT, level TEXT,
        blood_group TEXT, genotype TEXT, allergies TEXT, chronic_conditions TEXT,
        nok_name TEXT, nok_relationship TEXT, nok_phone TEXT, nok_address TEXT,
        registered_by INT REFERENCES users(id) ON DELETE SET NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS idx_patients_name ON patients (lower(last_name), lower(first_name))`,
      `CREATE INDEX IF NOT EXISTS idx_patients_idno ON patients (id_no)`,
      BACKFILL_PATIENTS_SQL,
      `CREATE TABLE IF NOT EXISTS visits (
        id SERIAL PRIMARY KEY,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        appointment_id INT UNIQUE REFERENCES appointments(id) ON DELETE SET NULL,
        doctor_id INT REFERENCES users(id) ON DELETE SET NULL,
        visit_date DATE NOT NULL DEFAULT CURRENT_DATE, queue_no INT,
        type TEXT NOT NULL DEFAULT 'walk_in' CHECK (type IN ('walk_in','appointment','follow_up','emergency')),
        priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent','emergency')),
        status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','triage','waiting_doctor','in_consultation','awaiting_lab','awaiting_pharmacy','completed','cancelled')),
        complaint TEXT, created_by INT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), closed_at TIMESTAMPTZ)`,
      `CREATE INDEX IF NOT EXISTS idx_visits_date ON visits (visit_date, status)`,
      `CREATE INDEX IF NOT EXISTS idx_visits_patient ON visits (patient_id, visit_date)`,
      `CREATE TABLE IF NOT EXISTS triage (
        id SERIAL PRIMARY KEY, visit_id INT NOT NULL UNIQUE REFERENCES visits(id) ON DELETE CASCADE,
        bp_systolic INT, bp_diastolic INT, temperature NUMERIC(4,1), pulse INT, resp_rate INT, spo2 INT,
        weight NUMERIC(5,1), height NUMERIC(5,1), pain_score INT CHECK (pain_score BETWEEN 0 AND 10), notes TEXT,
        recorded_by INT REFERENCES users(id) ON DELETE SET NULL, recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS icd10_codes (code TEXT PRIMARY KEY, description TEXT NOT NULL, category TEXT)`,
      ICD10_INSERT,
      `CREATE TABLE IF NOT EXISTS diagnoses (
        id SERIAL PRIMARY KEY, visit_id INT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, icd10_code TEXT, description TEXT NOT NULL,
        dx_type TEXT NOT NULL DEFAULT 'primary' CHECK (dx_type IN ('primary','secondary')),
        created_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS lab_requests (
        id SERIAL PRIMARY KEY, visit_id INT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, test_name TEXT NOT NULL, category TEXT,
        priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent')),
        status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','collected','completed','cancelled')),
        clinical_note TEXT, requested_by INT REFERENCES users(id) ON DELETE SET NULL, requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        result_text TEXT, result_value TEXT, unit TEXT, reference_range TEXT,
        flag TEXT CHECK (flag IN ('normal','high','low','critical')),
        resulted_by INT REFERENCES users(id) ON DELETE SET NULL, resulted_at TIMESTAMPTZ)`,
      `CREATE TABLE IF NOT EXISTS medical_certificates (
        id SERIAL PRIMARY KEY, cert_no TEXT NOT NULL UNIQUE, visit_id INT REFERENCES visits(id) ON DELETE SET NULL,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, doctor_id INT REFERENCES users(id) ON DELETE SET NULL,
        cert_type TEXT NOT NULL DEFAULT 'sick_leave' CHECK (cert_type IN ('sick_leave','fitness','rest')),
        diagnosis_summary TEXT, remarks TEXT, from_date DATE, to_date DATE, days INT,
        issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS referrals (
        id SERIAL PRIMARY KEY, ref_no TEXT NOT NULL UNIQUE, visit_id INT REFERENCES visits(id) ON DELETE SET NULL,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE, doctor_id INT REFERENCES users(id) ON DELETE SET NULL,
        referred_to TEXT NOT NULL, department TEXT, reason TEXT NOT NULL, clinical_summary TEXT,
        urgency TEXT NOT NULL DEFAULT 'routine' CHECK (urgency IN ('routine','urgent','emergency')),
        issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS immunizations (
        id SERIAL PRIMARY KEY, patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        vaccine TEXT NOT NULL, dose TEXT, date_given DATE NOT NULL, batch_no TEXT, next_due DATE, notes TEXT,
        given_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS audit_log (
        id BIGSERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL, user_name TEXT, role TEXT,
        action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, detail TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at DESC)`,
      `ALTER TABLE consultation_records ADD COLUMN IF NOT EXISTS visit_id INT REFERENCES visits(id) ON DELETE SET NULL`,
      `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS visit_id INT REFERENCES visits(id) ON DELETE SET NULL`,
      `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_at TIMESTAMPTZ`,
      `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_by INT REFERENCES users(id) ON DELETE SET NULL`,
      `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispense_note TEXT`,
    ],
  },
  {
    id: "004_visit_consultation",
    // Consultation records and prescriptions can now belong to a clinic VISIT (walk-ins have no appointment and
    // may have no portal login), so appointment_id / student_id become optional and visit_id is unique.
    statements: [
      `ALTER TABLE consultation_records ALTER COLUMN appointment_id DROP NOT NULL`,
      `ALTER TABLE consultation_records ALTER COLUMN student_id DROP NOT NULL`,
      `ALTER TABLE consultation_records ADD COLUMN IF NOT EXISTS patient_id INT REFERENCES patients(id) ON DELETE CASCADE`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_consultation_visit ON consultation_records (visit_id)`,
      `ALTER TABLE prescriptions ALTER COLUMN appointment_id DROP NOT NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_prescription_visit ON prescriptions (visit_id)`,
    ],
  },
  {
    id: "005_security",
    // Login tracking, lockout after repeated failures, and forced password change after an admin reset.
    statements: [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_logins INT NOT NULL DEFAULT 0`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE`,
    ],
  },
  {
    id: "006_pharmacy_stock",
    // Formulary + stock ledger. Stock on hand = SUM(stock_movements.qty) per drug (receive +, dispense -, adjust +/-).
    statements: [
      `CREATE TABLE IF NOT EXISTS drugs (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, form TEXT, reorder_level INT NOT NULL DEFAULT 20,
        active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS stock_movements (
        id BIGSERIAL PRIMARY KEY, drug_id INT NOT NULL REFERENCES drugs(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('receive','dispense','adjust')), qty INT NOT NULL,
        batch_no TEXT, expiry_date DATE, note TEXT, prescription_id INT REFERENCES prescriptions(id) ON DELETE SET NULL,
        user_id INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS idx_stock_drug ON stock_movements (drug_id)`,
      DRUG_INSERT,
    ],
  },
  {
    id: "007_nursing_notes",
    statements: [
      `CREATE TABLE IF NOT EXISTS nursing_notes (
        id SERIAL PRIMARY KEY, visit_id INT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        note_type TEXT NOT NULL DEFAULT 'observation' CHECK (note_type IN ('observation','procedure','medication_given','education','other')),
        note TEXT NOT NULL, created_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS idx_nursing_visit ON nursing_notes (visit_id)`,
    ],
  },
  {
    id: "008_billing",
    // Price list, one invoice per visit, line items, payments with receipt numbers. Money is NUMERIC(12,2) Naira.
    statements: [
      `CREATE TABLE IF NOT EXISTS services (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, category TEXT NOT NULL DEFAULT 'other',
        price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0), active BOOLEAN NOT NULL DEFAULT TRUE)`,
      `ALTER TABLE drugs ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12,2) NOT NULL DEFAULT 0`,
      `CREATE TABLE IF NOT EXISTS invoices (
        id SERIAL PRIMARY KEY, invoice_no TEXT UNIQUE, visit_id INT REFERENCES visits(id) ON DELETE SET NULL,
        patient_id INT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','paid','waived','void')),
        discount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0), note TEXT,
        created_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_visit ON invoices (visit_id) WHERE status <> 'void'`,
      `CREATE TABLE IF NOT EXISTS invoice_items (
        id SERIAL PRIMARY KEY, invoice_id INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE, description TEXT NOT NULL,
        qty INT NOT NULL DEFAULT 1 CHECK (qty > 0), unit_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('consultation','lab','drug','document','manual')))`,
      `CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY, invoice_id INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE, receipt_no TEXT UNIQUE,
        amount NUMERIC(12,2) NOT NULL CHECK (amount > 0), method TEXT NOT NULL CHECK (method IN ('cash','pos','transfer')),
        reference TEXT, received_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS idx_invoice_items ON invoice_items (invoice_id)`,
      `CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments (invoice_id)`,
      SERVICE_INSERT,
    ],
  },
  {
    id: "009_patient_photo",
    // Patient passport photo stored as a data URL (small, resized client-side; capped server-side).
    statements: [
      `ALTER TABLE patients ADD COLUMN IF NOT EXISTS photo_url TEXT`,
    ],
  },
  {
    id: "010_clinic_settings",
    // Editable clinic identity used by letterheads and printable documents. Values are placeholders the admin edits.
    statements: [
      `CREATE TABLE IF NOT EXISTS clinic_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `INSERT INTO clinic_settings (key, value) VALUES
         ('name', 'Bayero University, Kano'),
         ('clinic_name', 'University Clinic'),
         ('address', 'BUK Campus, Kano, Nigeria'),
         ('phone', ''),
         ('email', 'clinic@buk.edu.ng'),
         ('working_hours', 'Monday – Friday 8:00 – 16:00')
       ON CONFLICT (key) DO NOTHING`,
    ],
  },
  {
    id: "011_telemedicine",
    // Live chat with a doctor (auto-routed to free online doctors) + AI health assistant sessions.
    // chat_messages.sender_role: patient | doctor | ai | system (system = routing/review notices).
    statements: [
      `CREATE TABLE IF NOT EXISTS user_presence (
        user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        accepting_chats BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS chat_sessions (
        id SERIAL PRIMARY KEY,
        patient_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        doctor_id INT REFERENCES users(id) ON DELETE SET NULL,
        channel TEXT NOT NULL DEFAULT 'doctor' CHECK (channel IN ('doctor','ai')),
        status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','active','closed','abandoned')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        answered_at TIMESTAMPTZ,
        closed_at TIMESTAMPTZ,
        closed_reason TEXT,
        ai_verdict TEXT CHECK (ai_verdict IS NULL OR ai_verdict IN ('self_care_ok','needs_in_person')),
        ai_reviewed_by INT REFERENCES users(id) ON DELETE SET NULL,
        ai_reviewed_at TIMESTAMPTZ)`,
      `CREATE TABLE IF NOT EXISTS chat_messages (
        id BIGSERIAL PRIMARY KEY,
        session_id INT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
        sender_role TEXT NOT NULL CHECK (sender_role IN ('patient','doctor','ai','system')),
        sender_id INT REFERENCES users(id) ON DELETE SET NULL,
        body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS idx_chat_msgs_session ON chat_messages (session_id, id)`,
      `CREATE INDEX IF NOT EXISTS idx_chat_sessions_doctor ON chat_sessions (doctor_id, status)`,
      `CREATE INDEX IF NOT EXISTS idx_chat_sessions_channel_status ON chat_sessions (channel, status)`,
    ],
  },
];

/** exec(text, params?) must return a Promise of an array of row objects. */
export async function runMigrations(exec) {
  await exec(`CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const rows = await exec(`SELECT id FROM schema_migrations`);
  const done = new Set(rows.map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    for (const s of m.statements) await exec(s);
    await exec(`INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING`, [m.id]);
  }
}
