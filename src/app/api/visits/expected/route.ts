import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { nowLagos } from "@/lib/slots";
import type { ExpectedAppointment } from "@/lib/visits-types";

export const dynamic = "force-dynamic";

// Today's booked in-person appointments whose patient has not been checked in yet.
export async function GET() {
  const { error } = await requireRole("records", "nurse", "admin");
  if (error) return error;
  const rows = await query<ExpectedAppointment>(
    `SELECT a.id AS appointment_id, to_char(a.appt_time,'HH24:MI') AS time, a.reason, a.doctor_id, d.name AS doctor_name,
            p.id AS patient_id, p.patient_no, trim(p.first_name || ' ' || p.last_name) AS patient_name
     FROM appointments a
     JOIN patients p ON p.user_id = a.student_id
     JOIN users d ON d.id = a.doctor_id
     WHERE a.appt_date = $1 AND a.status = 'booked' AND a.mode IS DISTINCT FROM 'online'
       AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.appointment_id = a.id)
     ORDER BY a.appt_time`,
    [nowLagos().date]
  );
  return json({ appointments: rows });
}
