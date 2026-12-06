import { query } from "./db";
import { getPatient } from "./patients";
import { isoTs, parseItems } from "./prescriptions";
import { CERT_LABEL } from "./documents-types";
import type { ChartDiagnosis, ChartDocument, ChartImmunization, ChartLab, ChartVisit, ChartVitals, PatientChartData } from "./chart-types";

/** Visit statuses where the doctor has started: only these appear in the patient's own portal. */
const PATIENT_VISIBLE = ["in_consultation", "awaiting_lab", "awaiting_pharmacy", "completed"];

/**
 * Builds a patient's full chart. `audience: "patient"` returns only what the patient may see in the portal:
 * visits the doctor has seen, completed lab results, sent prescriptions, no history/examination text and never private notes.
 */
export async function loadChart(patientId: number, audience: "staff" | "patient"): Promise<PatientChartData | null> {
  const patient = await getPatient(patientId);
  if (!patient) return null;

  const visitRows = await query<{ id: number; visit_date: string; type: string; status: string; doctor_name: string | null; complaint: string | null }>(
    `SELECT v.id, to_char(v.visit_date,'YYYY-MM-DD') AS visit_date, v.type, v.status, d.name AS doctor_name, v.complaint
     FROM visits v LEFT JOIN users d ON d.id = v.doctor_id
     WHERE v.patient_id = $1 AND v.status <> 'cancelled'
     ORDER BY v.visit_date DESC, v.id DESC LIMIT 200`,
    [patientId]
  );
  const visitsAll = audience === "patient" ? visitRows.filter((v) => PATIENT_VISIBLE.includes(v.status)) : visitRows;
  const ids = visitsAll.map((v) => v.id);

  let dxRows: Array<ChartDiagnosis & { visit_id: number }> = [];
  let triRows: Array<ChartVitals & { visit_id: number }> = [];
  let recRows: Array<{ visit_id: number; history: string | null; examination: string | null; treatment_plan: string | null; advice: string | null; follow_up_date: string | null }> = [];
  let rxRows: Array<{ visit_id: number; rx_no: string; items: unknown; instructions: string | null; dispensed_at: string | null }> = [];
  let labRows: Array<ChartLab & { visit_id: number }> = [];
  let nurseRows: Array<{ visit_id: number; note_type: string; note: string; created_by_name: string | null; created_at: string }> = [];

  if (ids.length) {
    dxRows = await query("SELECT visit_id, icd10_code, description, dx_type FROM diagnoses WHERE visit_id = ANY($1) ORDER BY dx_type, id", [ids]);
    triRows = await query(
      `SELECT visit_id, bp_systolic, bp_diastolic, temperature::float AS temperature, pulse, resp_rate, spo2,
              weight::float AS weight, height::float AS height, pain_score FROM triage WHERE visit_id = ANY($1)`,
      [ids]
    );
    recRows = await query(
      `SELECT visit_id, history, examination, treatment_plan, advice, to_char(follow_up_date,'YYYY-MM-DD') AS follow_up_date
       FROM consultation_records WHERE visit_id = ANY($1)`,
      [ids]
    );
    rxRows = await query(
      `SELECT visit_id, rx_no, items, instructions, dispensed_at::text AS dispensed_at FROM prescriptions
       WHERE visit_id = ANY($1) ${audience === "patient" ? "AND sent_at IS NOT NULL" : ""}`,
      [ids]
    );
    labRows = await query(
      `SELECT visit_id, id, test_name, status, result_value, unit, reference_range, flag, result_text, resulted_at::text AS resulted_at
       FROM lab_requests WHERE visit_id = ANY($1) AND ${audience === "patient" ? "status = 'completed'" : "status <> 'cancelled'"} ORDER BY id`,
      [ids]
    );
    if (audience === "staff") {
      // Nursing notes are for clinical staff only (nurse/admin write, doctor reads, records never).
      nurseRows = await query(
        `SELECT visit_id, note_type, note, created_by_name, created_at::text AS created_at FROM
           (SELECT n.visit_id, n.note_type, n.note, u.name AS created_by_name, n.created_at, n.id FROM nursing_notes n LEFT JOIN users u ON u.id = n.created_by WHERE n.visit_id = ANY($1)) x
         ORDER BY x.id`,
        [ids]
      );
    }
  }

  const visits: ChartVisit[] = visitsAll.map((v) => {
    const rec = recRows.find((r) => r.visit_id === v.id);
    const rx = rxRows.find((r) => r.visit_id === v.id);
    const tri = triRows.find((t) => t.visit_id === v.id);
    return {
      ...v,
      diagnoses: dxRows.filter((d) => d.visit_id === v.id).map(({ icd10_code, description, dx_type }) => ({ icd10_code, description, dx_type })),
      vitals: tri
        ? { bp_systolic: tri.bp_systolic, bp_diastolic: tri.bp_diastolic, temperature: tri.temperature, pulse: tri.pulse, resp_rate: tri.resp_rate, spo2: tri.spo2, weight: tri.weight, height: tri.height, pain_score: tri.pain_score }
        : null,
      history: audience === "staff" ? rec?.history ?? null : null,
      examination: audience === "staff" ? rec?.examination ?? null : null,
      treatment_plan: rec?.treatment_plan ?? null,
      advice: rec?.advice ?? null,
      follow_up_date: rec?.follow_up_date ?? null,
      prescription: rx ? { rx_no: rx.rx_no, items: parseItems(rx.items), instructions: rx.instructions ?? "", dispensed: !!rx.dispensed_at } : null,
      labs: labRows.filter((l) => l.visit_id === v.id).map(({ visit_id: _v, ...l }) => ({ ...l, resulted_at: l.resulted_at ? isoTs(l.resulted_at) : null })),
      nursing_notes: nurseRows.filter((n) => n.visit_id === v.id).map(({ visit_id: _n, ...n }) => ({ ...n, created_at: isoTs(n.created_at) })),
    };
  });

  const immunizations = await query<ChartImmunization>(
    `SELECT i.id, i.vaccine, i.dose, to_char(i.date_given,'YYYY-MM-DD') AS date_given, i.batch_no, to_char(i.next_due,'YYYY-MM-DD') AS next_due, i.notes, u.name AS given_by_name
     FROM immunizations i LEFT JOIN users u ON u.id = i.given_by WHERE i.patient_id = $1 ORDER BY i.date_given DESC, i.id DESC`,
    [patientId]
  );

  const certs = await query<{ id: number; cert_no: string; cert_type: keyof typeof CERT_LABEL; issued_at: string; visit_id: number | null }>(
    "SELECT id, cert_no, cert_type, issued_at::text AS issued_at, visit_id FROM medical_certificates WHERE patient_id = $1",
    [patientId]
  );
  const refs = await query<{ id: number; ref_no: string; referred_to: string; issued_at: string; visit_id: number | null }>(
    "SELECT id, ref_no, referred_to, issued_at::text AS issued_at, visit_id FROM referrals WHERE patient_id = $1",
    [patientId]
  );
  const documents: ChartDocument[] = [
    ...certs.map((c) => ({ kind: "certificate" as const, id: c.id, no: c.cert_no, title: CERT_LABEL[c.cert_type] ?? "Medical certificate", issued_at: isoTs(c.issued_at), visit_id: c.visit_id })),
    ...refs.map((r) => ({ kind: "referral" as const, id: r.id, no: r.ref_no, title: `Referral to ${r.referred_to}`, issued_at: isoTs(r.issued_at), visit_id: r.visit_id })),
  ].sort((a, b) => b.issued_at.localeCompare(a.issued_at));

  return { audience, patient, visits, immunizations, documents };
}
