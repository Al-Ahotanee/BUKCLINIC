import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { nowLagos, isValidDate } from "@/lib/slots";
import { VISIT_SELECT, VISIT_ORDER } from "@/lib/visits";
import { OPEN_STATUSES, type Visit } from "@/lib/visits-types";

export const dynamic = "force-dynamic";

// List visits for one day (default today): ?date=YYYY-MM-DD&open=1 (open = not completed/cancelled)
export async function GET(req: Request) {
  const { error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const date = sp.get("date") || nowLagos().date;
  if (!isValidDate(date)) return fail("Invalid date");
  const onlyOpen = sp.get("open") === "1";
  const rows = await query<Visit>(
    `${VISIT_SELECT} WHERE v.visit_date = $1 ${onlyOpen ? `AND v.status = ANY($2)` : ""} ${VISIT_ORDER}`,
    onlyOpen ? [date, OPEN_STATUSES] : [date]
  );
  return json({ date, visits: rows });
}

// Check a patient in (opens today's visit and issues a queue number).
export async function POST(req: Request) {
  const { user, error } = await requireRole("records", "nurse", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as {
    patient_id?: number; type?: string; priority?: string; complaint?: string; doctor_id?: number | null; appointment_id?: number | null;
  };
  const patientId = Number(b.patient_id);
  if (!patientId) return fail("Choose a patient");
  const patient = await query<{ id: number; user_id: number | null }>("SELECT id, user_id FROM patients WHERE id = $1 AND active = TRUE", [patientId]);
  if (!patient.length) return fail("Patient not found", 404);

  const today = nowLagos().date;
  const open = await query<{ queue_no: number | null }>(
    "SELECT queue_no FROM visits WHERE patient_id = $1 AND visit_date = $2 AND status = ANY($3)",
    [patientId, today, OPEN_STATUSES]
  );
  if (open.length) return fail(`This patient is already checked in today (queue no. ${open[0].queue_no ?? "-"})`, 409);

  let type = ["walk_in", "follow_up", "emergency"].includes(b.type || "") ? (b.type as string) : "walk_in";
  const priority = ["routine", "urgent", "emergency"].includes(b.priority || "") ? (b.priority as string) : type === "emergency" ? "emergency" : "routine";
  let doctorId: number | null = b.doctor_id ? Number(b.doctor_id) : null;
  let appointmentId: number | null = null;
  let complaint = (b.complaint || "").trim().slice(0, 500) || null;

  if (b.appointment_id) {
    const appt = await query<{ id: number; student_id: number; doctor_id: number; status: string; appt_date: string; reason: string | null }>(
      "SELECT id, student_id, doctor_id, status, to_char(appt_date,'YYYY-MM-DD') AS appt_date, reason FROM appointments WHERE id = $1",
      [Number(b.appointment_id)]
    );
    const a = appt[0];
    if (!a || a.status !== "booked") return fail("Appointment not found or no longer booked", 404);
    if (patient[0].user_id !== a.student_id) return fail("This appointment belongs to a different patient", 400);
    if (a.appt_date !== today) return fail("Only today's appointments can be checked in", 400);
    const used = await query("SELECT id FROM visits WHERE appointment_id = $1", [a.id]);
    if (used.length) return fail("This appointment is already checked in", 409);
    appointmentId = a.id;
    doctorId = a.doctor_id;
    type = "appointment";
    complaint = complaint || a.reason;
  }
  if (doctorId) {
    const d = await query("SELECT id FROM users WHERE id = $1 AND role = 'doctor' AND active = TRUE", [doctorId]);
    if (!d.length) return fail("Doctor not found", 404);
  }

  const rows = await query<{ id: number; queue_no: number }>(
    `INSERT INTO visits (patient_id, appointment_id, doctor_id, visit_date, queue_no, type, priority, complaint, created_by)
     VALUES ($1,$2,$3,$4,(SELECT COALESCE(MAX(queue_no),0)+1 FROM visits WHERE visit_date = $4),$5,$6,$7,$8)
     RETURNING id, queue_no`,
    [patientId, appointmentId, doctorId, today, type, priority, complaint, user!.id]
  );
  await audit(user!, "check_in", "visit", rows[0].id, `patient ${patientId}, queue ${rows[0].queue_no}, ${priority}`);
  return json({ ok: true, id: rows[0].id, queue_no: rows[0].queue_no }, 201);
}
