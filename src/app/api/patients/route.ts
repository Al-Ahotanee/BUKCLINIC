import bcrypt from "bcryptjs";
import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { ALL_FIELDS, PATIENT_COLUMNS, cleanPatientInput, getPatient } from "@/lib/patients";
import type { Patient } from "@/lib/patients-types";

export const dynamic = "force-dynamic";

// Search patients: ?q=name | patient number | matric / staff number | phone.
// Paginated for huge registries: ?limit=<1..100> (default 50) &offset= (returns { patients, total }).
export async function GET(req: Request) {
  const { user, error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") || "").trim().toLowerCase().slice(0, 80);
  const like = `%${q}%`;
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 50, 1), 100);
  const offset = Math.max(Number(sp.get("offset")) || 0, 0);
  const where = `p.active = TRUE AND ($1 = '' OR lower(p.first_name || ' ' || coalesce(p.other_names,'') || ' ' || p.last_name) LIKE $2
     OR lower(p.patient_no) LIKE $2 OR lower(coalesce(p.id_no,'')) LIKE $2 OR coalesce(p.phone,'') LIKE $2)`;
  const [{ count }] = await query<{ count: number }>(`SELECT count(*)::int AS count FROM patients p WHERE ${where}`, [q, like]);
  const rows = await query<Patient>(
    `SELECT ${PATIENT_COLUMNS} FROM patients p
     WHERE ${where}
     ORDER BY p.created_at DESC, p.id DESC LIMIT $3 OFFSET $4`,
    [q, like, limit, offset]
  );
  if (q) await audit(user!, "search", "patient", null, q);
  return json({ patients: rows, total: count });
}

// Register a patient. Optionally creates a patient-portal login: { portal_email, portal_password }.
export async function POST(req: Request) {
  const { user, error } = await requireRole("records", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data, error: err } = cleanPatientInput(b, ALL_FIELDS, true, true);
  if (err) return fail(err);

  if (data.id_no) {
    const dup = await query<{ patient_no: string }>("SELECT patient_no FROM patients WHERE lower(id_no) = lower($1) AND active = TRUE", [data.id_no]);
    if (dup.length) return fail(`A patient with this ID number is already registered (${dup[0].patient_no})`, 409);
  }
  if (data.date_of_birth) {
    const dup = await query<{ patient_no: string }>(
      "SELECT patient_no FROM patients WHERE lower(first_name) = lower($1) AND lower(last_name) = lower($2) AND date_of_birth = $3 AND active = TRUE",
      [data.first_name, data.last_name, data.date_of_birth]
    );
    if (dup.length) return fail(`This patient looks already registered (${dup[0].patient_no})`, 409);
  }

  // Optional portal account
  let userId: number | null = null;
  const pEmail = typeof b.portal_email === "string" ? b.portal_email.trim().toLowerCase() : "";
  const pPass = typeof b.portal_password === "string" ? b.portal_password : "";
  if (pEmail || pPass) {
    if (!/^\S+@\S+\.\S+$/.test(pEmail)) return fail("Enter a valid email for the patient portal account");
    if (pPass.length < 8) return fail("Portal password must be at least 8 characters");
    const taken = await query("SELECT id FROM users WHERE email = $1", [pEmail]);
    if (taken.length) return fail("That email already has an account", 409);
    const hash = await bcrypt.hash(pPass, 10);
    const u = await query<{ id: number }>(
      "INSERT INTO users (role, name, email, password_hash, matric_no, phone) VALUES ('patient', $1, $2, $3, $4, $5) RETURNING id",
      [[data.first_name, data.last_name].join(" "), pEmail, hash, data.id_no, data.phone]
    );
    userId = u[0].id;
  }

  const cols = Object.keys(data);
  const vals = cols.map((c) => data[c]);
  const ins = await query<{ id: number }>(
    `INSERT INTO patients (${cols.join(",")}, user_id, registered_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}, $${cols.length + 1}, $${cols.length + 2}) RETURNING id`,
    [...vals, userId, user!.id]
  );
  const patient = await getPatient(ins[0].id);
  await audit(user!, "register", "patient", ins[0].id, patient?.patient_no);
  return json({ patient }, 201);
}
