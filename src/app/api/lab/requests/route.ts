import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { nowLagos } from "@/lib/slots";
import type { LabWorkItem } from "@/lib/ancillary-types";

export const dynamic = "force-dynamic";

export const LAB_SELECT = `
  SELECT l.id, l.visit_id, l.test_name, l.category, l.priority, l.status, l.clinical_note,
         to_char(l.requested_at AT TIME ZONE 'Africa/Lagos','HH24:MI') AS requested_time, u.name AS requested_by_name,
         p.id AS patient_id, p.patient_no, trim(p.first_name || ' ' || p.last_name) AS patient_name, p.sex,
         to_char(p.date_of_birth,'YYYY-MM-DD') AS date_of_birth,
         l.result_value, l.unit, l.reference_range, l.flag, l.result_text,
         to_char(l.resulted_at AT TIME ZONE 'Africa/Lagos','HH24:MI') AS resulted_time
  FROM lab_requests l
  JOIN patients p ON p.id = l.patient_id
  LEFT JOIN users u ON u.id = l.requested_by`;

// Laboratory worklist: ?view=pending (default) | done (completed today)
export async function GET(req: Request) {
  const { error } = await requireRole("lab", "admin", "doctor");
  if (error) return error;
  const view = new URL(req.url).searchParams.get("view") === "done" ? "done" : "pending";
  const rows =
    view === "pending"
      ? await query<LabWorkItem>(`${LAB_SELECT} WHERE l.status IN ('requested','collected') ORDER BY (l.priority = 'urgent') DESC, l.id`)
      : await query<LabWorkItem>(`${LAB_SELECT} WHERE l.status = 'completed' AND (l.resulted_at AT TIME ZONE 'Africa/Lagos')::date = $1 ORDER BY l.resulted_at DESC`, [nowLagos().date]);
  return json({ view, requests: rows });
}
