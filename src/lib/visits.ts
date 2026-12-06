import { query } from "./db";
import { TRIAGE_FIELDS, type Visit } from "./visits-types";

/** Visit row joined with patient + doctor, ready for the queue UI. */
export const VISIT_SELECT = `
  SELECT v.id, v.patient_id, p.patient_no, trim(p.first_name || ' ' || p.last_name) AS patient_name, p.sex,
         to_char(p.date_of_birth,'YYYY-MM-DD') AS date_of_birth, p.allergies,
         v.appointment_id, v.doctor_id, d.name AS doctor_name, to_char(v.visit_date,'YYYY-MM-DD') AS visit_date,
         v.queue_no, v.type, v.priority, v.status, v.complaint,
         to_char(v.created_at AT TIME ZONE 'Africa/Lagos','HH24:MI') AS arrived, (t.id IS NOT NULL) AS triaged
  FROM visits v
  JOIN patients p ON p.id = v.patient_id
  LEFT JOIN users d ON d.id = v.doctor_id
  LEFT JOIN triage t ON t.visit_id = v.id`;

export const VISIT_ORDER = `ORDER BY CASE v.priority WHEN 'emergency' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END, v.queue_no NULLS LAST, v.id`;

export async function getVisit(id: number): Promise<Visit | null> {
  const rows = await query<Visit>(`${VISIT_SELECT} WHERE v.id = $1`, [id]);
  return rows[0] ?? null;
}

const RANGES: Record<(typeof TRIAGE_FIELDS)[number], [number, number, string]> = {
  bp_systolic: [50, 280, "Systolic BP"],
  bp_diastolic: [30, 180, "Diastolic BP"],
  temperature: [30, 45, "Temperature"],
  pulse: [20, 250, "Pulse"],
  resp_rate: [5, 80, "Respiratory rate"],
  spo2: [50, 100, "SpO2"],
  weight: [0.5, 400, "Weight"],
  height: [30, 250, "Height"],
  pain_score: [0, 10, "Pain score"],
};

/** Validates triage input. Empty values become null; out-of-range numbers are rejected. */
export function cleanTriage(b: Record<string, unknown>): { data: Record<string, number | string | null>; error?: string } {
  const data: Record<string, number | string | null> = {};
  for (const k of TRIAGE_FIELDS) {
    const raw = b[k];
    if (raw === undefined || raw === null || raw === "") {
      data[k] = null;
      continue;
    }
    const n = Number(raw);
    const [min, max, label] = RANGES[k];
    if (!Number.isFinite(n) || n < min || n > max) return { data, error: `${label} must be between ${min} and ${max}` };
    data[k] = ["pulse", "resp_rate", "spo2", "bp_systolic", "bp_diastolic", "pain_score"].includes(k) ? Math.round(n) : Math.round(n * 10) / 10;
  }
  if ((data.bp_systolic == null) !== (data.bp_diastolic == null)) return { data, error: "Enter both systolic and diastolic blood pressure" };
  if (data.bp_systolic != null && data.bp_diastolic != null && data.bp_systolic <= data.bp_diastolic) return { data, error: "Systolic pressure must be higher than diastolic" };
  data.notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 1000) || null : null;
  return { data };
}
