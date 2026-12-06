import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { FollowUp } from "@/lib/nursing-types";

export const dynamic = "force-dynamic";

// Patients the doctor asked to come back. ?days=N (default 14, max 90) looks ahead; overdue ones (up to 30 days back) are included.
// A follow-up counts as attended once the patient has a later visit on or after (follow-up date - 7 days).
export async function GET(req: Request) {
  const { user, error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 14));
  const rows = await query<FollowUp>(
    `SELECT v.id AS visit_id, p.id AS patient_id, p.patient_no, trim(p.first_name || ' ' || p.last_name) AS patient_name, p.phone,
            to_char(c.follow_up_date,'YYYY-MM-DD') AS follow_up_date, (c.follow_up_date - (NOW() AT TIME ZONE 'Africa/Lagos')::date)::int AS days_from_today,
            c.diagnosis, d.name AS doctor_name
     FROM consultation_records c
     JOIN visits v ON v.id = c.visit_id
     JOIN patients p ON p.id = v.patient_id
     LEFT JOIN users d ON d.id = COALESCE(v.doctor_id, c.doctor_id)
     WHERE c.follow_up_date IS NOT NULL
       AND c.follow_up_date BETWEEN (NOW() AT TIME ZONE 'Africa/Lagos')::date - 30 AND (NOW() AT TIME ZONE 'Africa/Lagos')::date + $1::int
       AND v.status <> 'cancelled' AND p.active = TRUE
       AND NOT EXISTS (SELECT 1 FROM visits v2 WHERE v2.patient_id = v.patient_id AND v2.id > v.id AND v2.status <> 'cancelled' AND v2.visit_date >= c.follow_up_date - 7)
     ORDER BY c.follow_up_date, p.last_name LIMIT 300`,
    [days]
  );
  await audit(user!, "view", "followups", null, `${days} days`);
  return json({ followups: rows });
}
