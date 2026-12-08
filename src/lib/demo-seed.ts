import bcrypt from "bcryptjs";
import type { PGlite } from "@electric-sql/pglite";
import { BACKFILL_PATIENTS_SQL } from "./migrations.mjs";

/**
 * Schema + demo data for the embedded preview database.
 *
 * The schema mirrors scripts/neon-setup.sql (and scripts/migrate.mjs) exactly,
 * so behaviour in preview matches a production Neon deployment.
 * Seeding runs only once — when the users table is empty.
 */


function lagosNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = g("hour") === "24" ? "00" : g("hour");
  return {
    date: `${g("year")}-${g("month")}-${g("day")}`,
    minutes: Number(hour) * 60 + Number(g("minute")),
  };
}

function addDays(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Picks a realistic "booked" slot for the demo: later today when the morning
// clinic is still ahead, otherwise tomorrow at 09:00.
function upcomingSlot() {
  const now = lagosNow();
  // Mon-Fri 09:00-13:00 schedule, 20-minute slots (09:00 ... 12:40)
  const day = new Date(now.date + "T00:00:00Z").getUTCDay();
  if (day >= 1 && day <= 5 && now.minutes < 12 * 60 + 40) {
    const slot = Math.ceil((now.minutes + 90) / 20) * 20; // ~1.5h from now, snapped to 20 min
    if (slot >= 9 * 60 && slot <= 12 * 60 + 40) {
      return { date: now.date, time: `${String(Math.floor(slot / 60)).padStart(2, "0")}:${String(slot % 60).padStart(2, "0")}` };
    }
  }
  return { date: addDays(now.date, 1), time: "09:00" };
}

function pastDate(daysAgo: number) {
  return addDays(lagosNow().date, -daysAgo);
}

export async function seedDemoData(pg: PGlite) {
  const existing = await pg.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users");
  if (Number(existing.rows[0]?.count ?? 0) > 0) return;

  const adminHash = await bcrypt.hash("Admin123!", 10);
  const doctorHash = await bcrypt.hash("Doctor123!", 10);
  const studentHash = await bcrypt.hash("Student123!", 10);

  // Admin
  await pg.query(
    "INSERT INTO users (role, name, email, password_hash) VALUES ('admin', 'Clinic Administrator', 'admin@buk.edu.ng', $1)",
    [adminHash]
  );

  // Doctors
  const doctors = [
    ["Dr. Aisha Bello", "dr.bello@buk.edu.ng", "General Practitioner"],
    ["Dr. Musa Danladi", "dr.danladi@buk.edu.ng", "Family Medicine"],
    ["Dr. Fatima Yusuf", "dr.yusuf@buk.edu.ng", "Pediatrics"],
  ];
  const doctorIds: number[] = [];
  for (const [name, email, spec] of doctors) {
    const r = await pg.query<{ id: number }>(
      "INSERT INTO users (role, name, email, password_hash, specialization) VALUES ('doctor', $1, $2, $3, $4) RETURNING id",
      [name, email, doctorHash, spec]
    );
    doctorIds.push(r.rows[0].id);
  }

  // Weekly schedules
  // Bello: Mon-Fri 09:00-13:00 (20 min) — mirrors the production demo seed
  for (let wd = 1; wd <= 5; wd++) {
    await pg.query(
      "INSERT INTO schedules (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES ($1, $2, '09:00', '13:00', 20)",
      [doctorIds[0], wd]
    );
  }
  // Danladi: Mon-Fri 09:00-13:00 plus Tue/Thu 14:00-16:00 (30 min)
  for (let wd = 1; wd <= 5; wd++) {
    await pg.query(
      "INSERT INTO schedules (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES ($1, $2, '09:00', '13:00', 20)",
      [doctorIds[1], wd]
    );
  }
  for (const wd of [2, 4]) {
    await pg.query(
      "INSERT INTO schedules (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES ($1, $2, '14:00', '16:00', 30)",
      [doctorIds[1], wd]
    );
  }
  // Yusuf: Mon/Wed/Fri 09:00-12:00 (15 min)
  for (const wd of [1, 3, 5]) {
    await pg.query(
      "INSERT INTO schedules (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES ($1, $2, '09:00', '12:00', 15)",
      [doctorIds[2], wd]
    );
  }

  // Students
  const students = [
    ["Musa Ibrahim", "musa.ibrahim@student.buk.edu.ng", "UG22/PHY/1001", "08031234501"],
    ["Zainab Ado", "zainab.ado@student.buk.edu.ng", "UG21/CHE/0934", "08031234502"],
    ["Emeka Obi", "emeka.obi@student.buk.edu.ng", "UG23/BIO/1145", null],
  ];
  const studentIds: number[] = [];
  for (const [name, email, matric, phone] of students) {
    const r = await pg.query<{ id: number }>(
      "INSERT INTO users (role, name, email, password_hash, matric_no, phone) VALUES ('patient', $1, $2, $3, $4, $5) RETURNING id",
      [name, email, studentHash, matric, phone]
    );
    studentIds.push(r.rows[0].id);
  }

  // Staff accounts for the other roles (password Staff123!)
  const staffHash = await bcrypt.hash("Staff123!", 10);
  for (const [role, name, email, unit] of [
    ["records", "Hauwa Garba", "records@buk.edu.ng", "Records Office"],
    ["nurse", "Nurse Amina Sani", "nurse@buk.edu.ng", "Triage"],
    ["lab", "Ibrahim Kabir", "lab@buk.edu.ng", "Laboratory"],
    ["pharmacist", "Pharm. Zulai Musa", "pharmacy@buk.edu.ng", "Pharmacy"],
  ]) {
    await pg.query("INSERT INTO users (role, name, email, password_hash, specialization) VALUES ($1,$2,$3,$4,$5)", [role, name, email, staffHash, unit]);
  }
  // Patient records for the demo patient accounts
  await pg.query(BACKFILL_PATIENTS_SQL);

  // Appointments: history + upcoming, so every dashboard has real data
  const next = upcomingSlot();
  const appts: Array<[number, number, string, string, string | null, string]> = [
    // Musa's history
    [studentIds[0], doctorIds[0], pastDate(9), "09:20", "Persistent cough and chest discomfort", "completed"],
    [studentIds[0], doctorIds[1], pastDate(4), "10:00", "Follow-up on cough medication", "completed"],
    [studentIds[0], doctorIds[1], pastDate(2), "11:00", "Dental pain", "cancelled"],
    // Musa's upcoming booking
    [studentIds[0], doctorIds[0], next.date, next.time, "Recurring headaches after evening lectures", "booked"],
    // Zainab upcoming
    [studentIds[1], doctorIds[0], addDays(lagosNow().date, 1), "09:40", "Routine antenatal check", "booked"],
    // Emeka history
    [studentIds[2], doctorIds[2], pastDate(6), "09:00", "Sore throat and mild fever", "completed"],
  ];
  for (const [sid, did, date, time, reason, status] of appts) {
    await pg.query(
      "INSERT INTO appointments (student_id, doctor_id, appt_date, appt_time, reason, status) VALUES ($1,$2,$3,$4,$5,$6)",
      [sid, did, date, time, reason, status]
    );
  }

  // A short message thread between Musa and Dr. Bello
  const now = new Date();
  const hAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  await pg.query(
    "INSERT INTO messages (sender_id, receiver_id, body, created_at, read_at) VALUES ($1,$2,$3,$4,$5)",
    [studentIds[0], doctorIds[0], "Good afternoon Doctor. I have been having headaches after evening lectures this week. Should I come in?", hAgo(26), hAgo(25)]
  );
  await pg.query(
    "INSERT INTO messages (sender_id, receiver_id, body, created_at) VALUES ($1,$2,$3,$4)",
    [doctorIds[0], studentIds[0], "Good afternoon Musa. Yes, please book a consultation and mention the headaches. In the meantime, stay hydrated and reduce screen time at night.", hAgo(25)]
  );
  await pg.query(
    "INSERT INTO messages (sender_id, receiver_id, body, created_at) VALUES ($1,$2,$3,$4)",
    [studentIds[0], doctorIds[0], "Thank you Doctor. I just booked an appointment.", hAgo(2)]
  );
}

/** Opening stock for the demo formulary (only when no stock has ever been recorded). Production starts with an empty shelf. */
export async function seedDemoStock(pg: PGlite) {
  const has = await pg.query("SELECT 1 FROM stock_movements LIMIT 1");
  if (has.rows.length) return;
  const plus = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  await pg.query(
    `INSERT INTO stock_movements (drug_id, kind, qty, batch_no, expiry_date, note)
     SELECT id, 'receive', reorder_level * 4, 'OPEN-001', $1::date, 'Opening stock (demo)' FROM drugs`,
    [plus(400)]
  );
  // A few realistic alert cases
  await pg.query("UPDATE stock_movements SET qty = 8 WHERE drug_id = (SELECT id FROM drugs WHERE name = 'Ceftriaxone 1 g injection')");
  await pg.query("UPDATE stock_movements SET expiry_date = $1::date, batch_no = 'OPEN-EXP' WHERE drug_id = (SELECT id FROM drugs WHERE name = 'Cotrimoxazole 480 mg tablet')", [plus(45)]);
}

/**
 * A realistic 10-day clinic history (only when the visits table is empty) so the
 * admin reports, dashboards, lab worklist and pharmacy queue all have real data
 * to chart and list in the preview. Production starts empty.
 */
export async function seedDemoVisits(pg: PGlite): Promise<boolean> {
  const has = await pg.query("SELECT 1 FROM visits LIMIT 1");
  if (has.rows.length) return false;

  const patients = (await pg.query<{ id: number }>("SELECT id FROM patients ORDER BY id LIMIT 3")).rows.map((r) => r.id);
  if (patients.length < 3) return false;
  const ids = async (role: string) => (await pg.query<{ id: number }>("SELECT id FROM users WHERE role = $1 ORDER BY id", [role])).rows.map((r) => r.id);
  const docs = await ids("doctor");
  const nurses = await ids("nurse");
  const labs = await ids("lab");
  const pharms = await ids("pharmacist");
  const records = await ids("records");
  const doc = docs[0] ?? null, doc2 = docs[1] ?? doc, doc3 = docs[2] ?? doc;
  const nurse = nurses[0] ?? null, labTech = labs[0] ?? null, pharm = pharms[0] ?? null, rec = records[0] ?? null;
  const [p1, p2, p3] = patients;

  const ts = (daysAgo: number, hm: string) => `${pastDate(daysAgo)} ${hm}:00+01`;

  type V = { id: number };
  async function visit(p: number, daysAgo: number, inAt: string, opts: { type?: string; priority?: string; status?: string; complaint?: string; doctor?: number | null; closedAt?: string; queue?: number | null; triage?: string } & Record<string, unknown>) {
    const r = await pg.query<V>(
      `INSERT INTO visits (patient_id, doctor_id, visit_date, queue_no, type, priority, status, complaint, created_by, created_at, closed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [p, opts.doctor ?? null, pastDate(daysAgo), opts.queue ?? null, opts.type ?? "walk_in", opts.priority ?? "routine", opts.status ?? "completed", opts.complaint ?? null, rec, ts(daysAgo, inAt), opts.closedAt ? ts(daysAgo, opts.closedAt) : null]
    );
    const id = r.rows[0].id;
    if (opts.triage) {
      await pg.query(
        `INSERT INTO triage (visit_id, bp_systolic, bp_diastolic, temperature, pulse, resp_rate, spo2, pain_score, notes, recorded_by, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, 118, 76, 36.8, 78, 18, 98, 2, "Looks well, no distress.", nurse, ts(daysAgo, opts.triage)]
      );
    }
    return id;
  }
  async function dx(visitId: number, p: number, code: string | null, description: string, daysAgo: number) {
    await pg.query(
      "INSERT INTO diagnoses (visit_id, patient_id, icd10_code, description, dx_type, created_by, created_at) VALUES ($1,$2,$3,$4,'primary',$5,$6)",
      [visitId, p, code, description, doc, ts(daysAgo, "10:20")]
    );
  }
  async function consult(visitId: number, p: number, daysAgo: number, complaint: string, exam: string, diagnosis: string, plan: string) {
    await pg.query(
      `INSERT INTO consultation_records (visit_id, patient_id, doctor_id, chief_complaint, history, examination, diagnosis, treatment_plan, advice, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
      [visitId, p, doc, complaint, "No significant past medical history.", exam, diagnosis, plan, "Rest, fluids and review if symptoms persist.", ts(daysAgo, "10:30")]
    );
  }

  // --- Completed history over the last 10 days ---------------------------------
  const v1 = await visit(p1, 9, "09:02", { complaint: "Persistent cough and chest discomfort", triage: "09:10", closedAt: "09:48" });
  await dx(v1, p1, "J00", "Acute nasopharyngitis (common cold)", 9);
  await consult(v1, p1, 9, "Persistent cough for 5 days", "Chest clear, throat slightly red.", "Acute upper respiratory infection", "Paracetamol as needed, rest and fluids.");

  const v2 = await visit(p2, 8, "10:14", { doctor: doc2, triage: "10:26", closedAt: "11:05" });
  await dx(v2, p2, "B54", "Unspecified malaria", 8);
  await consult(v2, p2, 8, "Fever, chills and body ache", "Temperature 38.2 °C, otherwise well.", "Uncomplicated malaria", "Artemether/lumefantrine course, fluids.");
  await pg.query(
    `INSERT INTO lab_requests (visit_id, patient_id, test_name, category, priority, status, clinical_note, requested_by, requested_at, result_value, unit, reference_range, flag, result_text, resulted_by, resulted_at)
     VALUES ($1,$2,'Malaria parasite (MP) test','lab','routine','completed','Fever with chills',$3,$4,'Positive','—','Negative','critical','P. falciparum seen on blood film',$5,$6)`,
    [v2, p2, doc, ts(8, "10:40"), labTech, ts(8, "11:50")]
  );

  const v3 = await visit(p3, 7, "09:00", { type: "appointment", doctor: doc3, triage: "09:08", closedAt: "09:35" });
  await dx(v3, p3, "J03.9", "Acute tonsillitis, unspecified", 7);

  const v4 = await visit(p1, 6, "11:31", { type: "follow_up", triage: "11:39", closedAt: "12:10" });
  await dx(v4, p1, "B54", "Unspecified malaria", 6);
  await consult(v4, p1, 6, "Follow-up after malaria treatment", "Afebrile, eating well.", "Malaria, recovered", "Complete remaining medication.");

  const v5 = await visit(p2, 5, "13:07", { priority: "emergency", triage: "13:12", closedAt: "13:44" });
  await dx(v5, p2, "A09", "Infectious gastroenteritis and colitis", 5);
  await consult(v5, p2, 5, "Severe diarrhoea and vomiting since morning", "Mild dehydration, abdomen soft.", "Acute gastroenteritis", "ORS, zinc and antiemetic; review in 48 h if not settling.");

  const v6 = await visit(p3, 4, "09:47", { doctor: doc2, triage: "09:55", closedAt: "10:26" });
  await dx(v6, p3, "F41.9", "Anxiety disorder, unspecified", 4);

  const v7 = await visit(p1, 3, "08:52", { type: "appointment", triage: "09:00", closedAt: "09:38" });
  await dx(v7, p1, "G43.9", "Migraine, unspecified", 3);
  await consult(v7, p1, 3, "Recurring headaches", "No neurological signs.", "Migraine without aura", "Analgesia, hydration, sleep hygiene.");
  await pg.query(
    `INSERT INTO lab_requests (visit_id, patient_id, test_name, category, priority, status, requested_by, requested_at, result_value, unit, reference_range, flag, result_text, resulted_by, resulted_at)
     VALUES ($1,$2,'Full blood count (FBC)','lab','routine','completed',$3,$4,'11.2','g/dL','12 – 16','low','Mild anaemia; consider iron studies',$5,$6)`,
    [v7, p1, doc, ts(3, "09:20"), labTech, ts(3, "11:05")]
  );

  const v8 = await visit(p2, 2, "10:20", { triage: "10:29", closedAt: "11:02" });
  await dx(v8, p2, "D50.9", "Iron deficiency anaemia, unspecified", 2);

  const v9 = await visit(p3, 1, "09:16", { doctor: doc3, triage: "09:24", closedAt: "10:01" });
  await dx(v9, p3, "J02.9", "Acute pharyngitis, unspecified", 1);

  // Prescriptions: one dispensed (history) and one waiting (today)
  const yy = new Date().getUTCFullYear().toString().slice(2);
  const mm = String(new Date().getUTCMonth() + 1).padStart(2, "0");
  const [rx1] = (await pg.query<V>("INSERT INTO prescriptions (visit_id, rx_no, items, instructions, sent_at) VALUES ($1,$2,$3,$4,$5) RETURNING id", [
    v8, `RX-${yy}${mm}-00001`,
    JSON.stringify([{ drug: "Ferrous sulfate 200 mg tablet", dosage: "1 tablet", frequency: "Twice daily", duration: "30 days" }]),
    "Take with vitamin C; avoid tea within an hour of the dose.", ts(2, "10:45"),
  ])).rows;
  await pg.query("UPDATE prescriptions SET dispensed_at = $1, dispensed_by = $2, dispense_note = $3 WHERE id = $4", [ts(2, "11:20"), pharm, "Counselled on iron intake.", rx1.id]);
  await pg.query(
    "INSERT INTO prescriptions (visit_id, rx_no, items, instructions, sent_at) VALUES ($1,$2,$3,$4,$5)",
    [
      v7, `RX-${yy}${mm}-00002`,
      JSON.stringify([{ drug: "Paracetamol 500 mg tablet", dosage: "1–2 tablets", frequency: "Every 8 hours", duration: "5 days" }, { drug: "Ibuprofen 400 mg tablet", dosage: "1 tablet", frequency: "Twice daily", duration: "3 days" }]),
      "Take ibuprofen after food.", ts(1, "09:45"),
    ]
  );

  // Invoices: one fully paid, one part-paid (with payments across methods)
  const docNo = (prefix: string, id: number) => `${prefix}-${yy}${mm}-${String(id).padStart(5, "0")}`;
  for (const [v, p, items, payments] of [
    [v2, p2, [["Consultation", 1000, "consultation"], ["Malaria parasite (MP) test", 700, "lab"]], [[1700, "pos", "POS-88412", 8]]] as const,
    [v5, p2, [["Emergency consultation", 2000, "consultation"]], [[1000, "cash", null, 5], [1000, "transfer", "TRF-2026-771", 4]]] as const,
    [v8, p2, [["Consultation", 1000, "consultation"], ["Full blood count (FBC)", 2500, "lab"]], [[1000, "cash", null, 2]]] as const,
  ] as Array<[number, number, Array<[string, number, string]>, Array<[number, string, string | null, number]>]>) {
    const inv = (await pg.query<V>("INSERT INTO invoices (visit_id, patient_id, status, created_by, created_at) VALUES ($1,$2,'open',$3,$4) RETURNING id", [v, p, rec, ts(payments[0][3], "11:30")])).rows[0];
    await pg.query("UPDATE invoices SET invoice_no = $1 WHERE id = $2", [docNo("INV", inv.id), inv.id]);
    for (const [name, price, source] of items) {
      await pg.query("INSERT INTO invoice_items (invoice_id, description, qty, unit_price, source) VALUES ($1,$2,1,$3,$4)", [inv.id, name, price, source]);
    }
    for (const [amount, method, reference, daysAgo] of payments) {
      const pay = (await pg.query<V>("INSERT INTO payments (invoice_id, amount, method, reference, received_by, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [inv.id, amount, method, reference, rec, ts(daysAgo, "12:05")])).rows[0];
      await pg.query("UPDATE payments SET receipt_no = $1 WHERE id = $2", [docNo("RCT", pay.id), pay.id]);
    }
    await pg.query("UPDATE invoices SET status = 'paid' WHERE id = $1 AND (SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id = $1) >= (SELECT COALESCE(SUM(qty * unit_price),0) FROM invoice_items WHERE invoice_id = $1)", [inv.id]);
    await pg.query("UPDATE invoices SET status = 'partial' WHERE id = $1 AND status = 'open' AND (SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id = $1) > 0", [inv.id]);
  }

  // --- Today: a live queue, a pending lab request and a prescription to dispense
  const t1 = await visit(p2, 0, "09:05", { status: "waiting_doctor", queue: 1, complaint: "Fever and headache since yesterday", triage: "09:13" });
  void t1;
  const t2 = await visit(p1, 0, "09:40", { status: "awaiting_pharmacy", queue: 2, complaint: "Headache follow-up" });
  await pg.query(
    "INSERT INTO lab_requests (visit_id, patient_id, test_name, category, priority, status, clinical_note, requested_by, requested_at) VALUES ($1,$2,'Malaria parasite (MP) test','lab','urgent','requested','Fever 38.4 °C, headache',$3,$4)",
    [t2, p1, doc, ts(0, "10:05")]
  );
  await pg.query(
    "INSERT INTO prescriptions (visit_id, rx_no, items, instructions, sent_at) VALUES ($1,$2,$3,$4,$5)",
    [t2, `RX-${yy}${mm}-00003`, JSON.stringify([{ drug: "Paracetamol 500 mg tablet", dosage: "1 tablet", frequency: "Every 8 hours", duration: "3 days" }]), "Plenty of fluids.", ts(0, "10:15")]
  );
  await visit(p3, 0, "10:12", { status: "registered", queue: 3, complaint: "Sore throat" });
  return true;
}

/**
 * Demo telemedicine history (only when the chat_sessions table is empty): one
 * ended doctor chat and one AI consultation awaiting doctor review, so the
 * patient hub and the doctor live-chat console have content in the preview.
 * Production starts empty.
 */
export async function seedDemoTelemed(pg: PGlite, demoSeeded: boolean) {
  // Only a fresh DEMO database (seedDemoVisits just seeded) gets chat history —
  // a production upgrade must not gain phantom conversations from a new table.
  if (!demoSeeded) return;
  const has = await pg.query("SELECT 1 FROM chat_sessions LIMIT 1");
  if (has.rows.length) return;
  const [patient] = (await pg.query<{ id: number }>("SELECT id FROM users WHERE email = 'musa.ibrahim@student.buk.edu.ng'")).rows;
  const [doctor] = (await pg.query<{ id: number }>("SELECT id FROM users WHERE email = 'dr.bello@buk.edu.ng'")).rows;
  const [reviewer] = (await pg.query<{ id: number }>("SELECT id FROM users WHERE role = 'doctor' ORDER BY id LIMIT 1")).rows;
  if (!patient) return;

  const ts = (daysAgo: number, hm: string) => `${pastDate(daysAgo)} ${hm}:00+01`;
  async function msg(session: number, role: string, sender: number | null, body: string, at: string) {
    await pg.query("INSERT INTO chat_messages (session_id, sender_role, sender_id, body, created_at) VALUES ($1,$2,$3,$4,$5)", [session, role, sender, body, at]);
  }

  // Ended doctor chat (yesterday)
  const chat = (await pg.query<{ id: number }>(
    "INSERT INTO chat_sessions (patient_id, doctor_id, channel, status, created_at, answered_at, closed_at, closed_reason) VALUES ($1,$2,'doctor','closed',$3,$4,$5,$6) RETURNING id",
    [patient.id, doctor?.id ?? null, ts(1, "14:02"), ts(1, "14:06"), ts(1, "14:21"), "chat ended"]
  )).rows[0].id;
  await msg(chat, "system", null, "Looking for an available doctor…", ts(1, "14:02"));
  await msg(chat, "system", null, `${doctor ? "Dr. Aisha Bello" : "A doctor"} joined the conversation.`, ts(1, "14:06"));
  await msg(chat, "patient", patient.id, "Good afternoon doctor. Since last night I have a mild headache and my nose is blocked.", ts(1, "14:07"));
  await msg(chat, "doctor", doctor?.id ?? null, "Good afternoon. Any fever, cough or sore throat as well?", ts(1, "14:09"));
  await msg(chat, "patient", patient.id, "No fever that I noticed, just the blocked nose in the morning.", ts(1, "14:10"));
  await msg(chat, "doctor", doctor?.id ?? null, "That sounds like a common cold. Rest, plenty of fluids, and paracetamol if the headache troubles you. If you develop fever or it lasts beyond five days, come to the clinic for a check.", ts(1, "14:13"));
  await msg(chat, "patient", patient.id, "Thank you very much, doctor.", ts(1, "14:14"));
  await msg(chat, "system", null, "The doctor ended the chat.", ts(1, "14:21"));

  // AI consultation awaiting review (this morning)
  const ai = (await pg.query<{ id: number }>(
    "INSERT INTO chat_sessions (patient_id, channel, status, created_at) VALUES ($1,'ai','active',$2) RETURNING id",
    [patient.id, ts(0, "08:41")]
  )).rows[0].id;
  await msg(ai, "system", null, "You are now chatting with the BUK Clinic AI health assistant. It offers general guidance only — it cannot diagnose or prescribe. A doctor reviews AI consultations.", ts(0, "08:41"));
  await msg(ai, "patient", patient.id, "I have had a mild sore throat and sneezing since yesterday. No fever. What can I do?", ts(0, "08:42"));
  await msg(ai, "system", null, "Demo note: the AI assistant replies with a live Gemini or Groq API key configured (GEMINI_API_KEY / GROQ_API_KEY). This preview conversation shows the expected counselling style.", ts(0, "08:42"));
  await msg(ai, "patient", patient.id, "Understood — general advice only please.", ts(0, "08:43"));
  await msg(ai, "system", null, `Demo preview of an AI reply (counselling style):
That sounds like a common cold. Rest, take plenty of warm fluids, and salt-water gargles can ease the sore throat. Watch for fever above 38 °C, severe throat pain or difficulty swallowing — then come to the clinic.
SUMMARY: Sore throat and sneezing for one day, no fever. Advised rest, warm fluids and gargles; to visit the clinic if red flags appear.`, ts(0, "08:44"));
  await pg.query("UPDATE chat_sessions SET ai_verdict = NULL, ai_reviewed_by = NULL WHERE id = $1", [ai]);
  // reviewer placeholder keeps the review list non-empty on fresh previews
  void reviewer;
}
