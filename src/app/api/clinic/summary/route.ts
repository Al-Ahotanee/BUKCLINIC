import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { nowLagos } from "@/lib/slots";

export const dynamic = "force-dynamic";

// Headline numbers for the staff dashboards.
export async function GET() {
  const { error } = await requireRole("doctor", "nurse", "records", "lab", "pharmacist", "admin");
  if (error) return error;
  const today = nowLagos().date;
  const [r] = await query<{ patients: number; visits_today: number; waiting: number; appointments_today: number }>(
    `SELECT
       (SELECT COUNT(*)::int FROM patients WHERE active = TRUE) AS patients,
       (SELECT COUNT(*)::int FROM visits WHERE visit_date = $1 AND status <> 'cancelled') AS visits_today,
       (SELECT COUNT(*)::int FROM visits WHERE visit_date = $1 AND status IN ('registered','triage','waiting_doctor')) AS waiting,
       (SELECT COUNT(*)::int FROM appointments WHERE appt_date = $1 AND status = 'booked') AS appointments_today`,
    [today]
  );
  return json(r);
}
