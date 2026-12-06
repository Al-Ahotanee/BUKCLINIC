import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { LAB_SELECT } from "@/lib/lab-select";
import type { LabWorkItem } from "@/lib/ancillary-types";

export const dynamic = "force-dynamic";

// One visit's laboratory report. Staff (doctor, nurse, lab, admin) see every non-cancelled test;
// a patient sees only completed tests of their own visit. ?visit_id=N
export async function GET(req: Request) {
  const { user, error } = await requireRole("doctor", "nurse", "lab", "admin", "patient");
  if (error) return error;
  const visitId = Number(new URL(req.url).searchParams.get("visit_id"));
  if (!Number.isInteger(visitId) || visitId <= 0) return fail("visit_id required");

  const [visit] = await query<{ id: number; patient_id: number; visit_date: string; queue_no: number | null; type: string; doctor_name: string | null }>(
    `SELECT v.id, v.patient_id, to_char(v.visit_date,'YYYY-MM-DD') AS visit_date, v.queue_no, v.type, d.name AS doctor_name
     FROM visits v LEFT JOIN users d ON d.id = v.doctor_id WHERE v.id = $1`,
    [visitId]
  );
  if (!visit) return fail("Visit not found", 404);

  const isPatient = user!.role === "patient";
  if (isPatient) {
    const [mine] = await query<{ id: number }>("SELECT id FROM patients WHERE user_id = $1", [user!.id]);
    if (!mine || mine.id !== visit.patient_id) return fail("Visit not found", 404);
  }

  const tests = await query<LabWorkItem & { resulted_by_name: string | null }>(
    `SELECT s.*, rb.name AS resulted_by_name FROM (${LAB_SELECT} WHERE l.visit_id = $1 AND l.status ${isPatient ? "= 'completed'" : "<> 'cancelled'"} ORDER BY l.id) s
     LEFT JOIN lab_requests lr ON lr.id = s.id LEFT JOIN users rb ON rb.id = lr.resulted_by`,
    [visitId]
  );
  await audit(user!, "view", "lab_report", visitId, isPatient ? "own report" : undefined);
  return json({ visit: { id: visit.id, visit_date: visit.visit_date, queue_no: visit.queue_no, type: visit.type, doctor_name: visit.doctor_name }, tests });
}
