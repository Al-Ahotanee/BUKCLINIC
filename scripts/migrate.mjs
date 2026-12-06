// Creates tables and seeds the admin (and optional demo doctors).
// Run: npm run migrate   (needs .env.local with DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD)
import { neon } from "@neondatabase/serverless";
import bcrypt from "bcryptjs";
import { runMigrations, BACKFILL_PATIENTS_SQL } from "../src/lib/migrations.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Create .env.local first.");
  process.exit(1);
}
const sql = neon(url);

// Schema comes from src/lib/migrations.mjs (the app also runs these automatically on first use).
await runMigrations((text, params = []) => sql.query(text, params));
console.log("Tables ready.");

const adminEmail = (process.env.ADMIN_EMAIL || "admin@buk.edu.ng").toLowerCase();
const adminPass = process.env.ADMIN_PASSWORD || "Admin123!";
const existing = await sql.query("SELECT id FROM users WHERE email = $1", [adminEmail]);
if (existing.length === 0) {
  const hash = await bcrypt.hash(adminPass, 10);
  await sql.query(
    "INSERT INTO users (role, name, email, password_hash) VALUES ('admin', 'Clinic Administrator', $1, $2)",
    [adminEmail, hash]
  );
  console.log(`Admin created: ${adminEmail}`);
} else if (process.env.RESET_ADMIN_PASSWORD === "true") {
  const hash = await bcrypt.hash(adminPass, 10);
  await sql.query("UPDATE users SET password_hash = $1, active = TRUE WHERE email = $2", [hash, adminEmail]);
  console.log(`Admin password reset for ${adminEmail}`);
} else {
  console.log("Admin already exists, skipped. (Set RESET_ADMIN_PASSWORD=true to reset its password.)");
}

if (process.env.SEED_DEMO === "true") {
  const demo = [
    ["Dr. Aisha Bello", "dr.bello@buk.edu.ng", "General Practitioner"],
    ["Dr. Musa Danladi", "dr.danladi@buk.edu.ng", "Family Medicine"],
    ["Dr. Yusuf Abdullahi", "dr.yusuf@buk.edu.ng", "General Practitioner"],
  ];
  const hash = await bcrypt.hash("Doctor123!", 10);
  for (const [name, email, spec] of demo) {
    const r = await sql.query("SELECT id FROM users WHERE email = $1", [email]);
    if (r.length) continue;
    const ins = await sql.query(
      "INSERT INTO users (role, name, email, password_hash, specialization) VALUES ('doctor', $1, $2, $3, $4) RETURNING id",
      [name, email, hash, spec]
    );
    const id = ins[0].id;
    // Monday to Friday, 09:00-13:00, 20-minute slots
    for (let wd = 1; wd <= 5; wd++) {
      await sql.query(
        "INSERT INTO schedules (doctor_id, weekday, start_time, end_time, slot_minutes) VALUES ($1, $2, '09:00', '13:00', 20)",
        [id, wd]
      );
    }
    console.log(`Demo doctor created: ${email}`);
  }
  const studentEmail = "musa.ibrahim@student.buk.edu.ng";
  const sr = await sql.query("SELECT id FROM users WHERE email = $1", [studentEmail]);
  if (!sr.length) {
    const sh = await bcrypt.hash("Student123!", 10);
    await sql.query(
      "INSERT INTO users (role, name, email, password_hash, matric_no) VALUES ('patient', 'Musa Ibrahim', $1, $2, 'CST/21/0001')",
      [studentEmail, sh]
    );
    console.log(`Demo student created: ${studentEmail}`);
  }
  // Demo staff for the other roles (password Staff123!)
  const staffHash = await bcrypt.hash("Staff123!", 10);
  for (const [role, name, email, unit] of [
    ["records", "Hauwa Garba", "records@buk.edu.ng", "Records Office"],
    ["nurse", "Nurse Amina Sani", "nurse@buk.edu.ng", "Triage"],
    ["lab", "Ibrahim Kabir", "lab@buk.edu.ng", "Laboratory"],
    ["pharmacist", "Pharm. Zulai Musa", "pharmacy@buk.edu.ng", "Pharmacy"],
  ]) {
    const r = await sql.query("SELECT id FROM users WHERE email = $1", [email]);
    if (r.length) continue;
    await sql.query("INSERT INTO users (role, name, email, password_hash, specialization) VALUES ($1,$2,$3,$4,$5)", [role, name, email, staffHash, unit]);
    console.log(`Demo ${role} created: ${email}`);
  }
}
// Make sure every patient-portal account has a patient record
await sql.query(BACKFILL_PATIENTS_SQL);
console.log("Done.");
