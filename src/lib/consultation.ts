import { query } from "./db";
import { parseItems } from "./prescriptions";
import { EMPTY_RECORD, type ConsultationRecord } from "./records-types";
import type { ConsultationData, ConsultationPatient, DiagnosisItem, LabRequestRow } from "./consultation-types";
import type { Triage } from "./visits-types";
import { getVisit } from "./visits";

export const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Loads everything the consultation screen needs for one visit. Private notes are included (staff only). */
export async function loadConsultation(visitId: number): Promise<ConsultationData | null> {
  const visit = await getVisit(visitId);
  if (!visit) return null;

  const [p] = await query<ConsultationPatient>(
    `SELECT id, patient_no, trim(first_name || ' ' || last_name) AS name, sex, to_char(date_of_birth,'YYYY-MM-DD') AS date_of_birth,
            blood_group, genotype, allergies, chronic_conditions, phone FROM patients WHERE id = $1`,
    [visit.patient_id]
  );
  const [triage] = await query<Triage>(
    `SELECT visit_id, bp_systolic, bp_diastolic, temperature::float AS temperature, pulse, resp_rate, spo2,
            weight::float AS weight, height::float AS height, pain_score, notes FROM triage WHERE visit_id = $1`,
    [visitId]
  );

  const [r] = await query<Record<string, string | null>>(
    `SELECT chief_complaint, history, allergies, bp, temperature, pulse, weight, examination, diagnosis, treatment_plan, advice,
            to_char(follow_up_date,'YYYY-MM-DD') AS follow_up_date, private_notes FROM consultation_records WHERE visit_id = $1`,
    [visitId]
  );
  let record: ConsultationRecord;
  if (r) {
    record = { ...EMPTY_RECORD };
    for (const k of Object.keys(EMPTY_RECORD) as Array<keyof ConsultationRecord>) {
      if (k === "follow_up_date") record.follow_up_date = r.follow_up_date ?? null;
      else record[k] = r[k] ?? "";
    }
  } else {
    // First open: prefill from check-in, triage and the patient's recorded allergies.
    record = {
      ...EMPTY_RECORD,
      chief_complaint: visit.complaint ?? "",
      allergies: p?.allergies ?? "",
      bp: triage?.bp_systolic != null ? `${triage.bp_systolic}/${triage.bp_diastolic}` : "",
      temperature: triage?.temperature != null ? `${triage.temperature} °C` : "",
      pulse: triage?.pulse != null ? `${triage.pulse} bpm` : "",
      weight: triage?.weight != null ? `${triage.weight} kg` : "",
    };
  }

  const diagnoses = await query<DiagnosisItem>("SELECT icd10_code, description, dx_type FROM diagnoses WHERE visit_id = $1 ORDER BY dx_type, id", [visitId]);
  const [rx] = await query<{ rx_no: string; items: unknown; instructions: string | null; sent_at: string | null; updated_at: string; dispensed_at: string | null }>(
    "SELECT rx_no, items, instructions, sent_at::text AS sent_at, updated_at::text AS updated_at, dispensed_at::text AS dispensed_at FROM prescriptions WHERE visit_id = $1",
    [visitId]
  );
  const labs = await query<LabRequestRow>(
    `SELECT id, test_name, category, priority, status, clinical_note, requested_at::text AS requested_at, result_text, result_value, unit,
            reference_range, flag, resulted_at::text AS resulted_at FROM lab_requests WHERE visit_id = $1 AND status <> 'cancelled' ORDER BY id`,
    [visitId]
  );

  return {
    visit,
    patient: p,
    triage: triage ?? null,
    record,
    diagnoses,
    prescription: rx ? { rx_no: rx.rx_no, items: parseItems(rx.items), instructions: rx.instructions ?? "", sent_at: rx.sent_at, updated_at: rx.updated_at, dispensed_at: rx.dispensed_at } : null,
    labs,
  };
}

/** Where a visit goes when the doctor finishes: lab first, then pharmacy, otherwise it is complete. */
export async function statusAfterConsultation(visitId: number): Promise<"awaiting_lab" | "awaiting_pharmacy" | "completed"> {
  const labs = await query("SELECT id FROM lab_requests WHERE visit_id = $1 AND status IN ('requested','collected')", [visitId]);
  if (labs.length) return "awaiting_lab";
  const rx = await query("SELECT id FROM prescriptions WHERE visit_id = $1 AND sent_at IS NOT NULL AND dispensed_at IS NULL", [visitId]);
  return rx.length ? "awaiting_pharmacy" : "completed";
}

/**
 * Call after a laboratory or pharmacy action. Moves a visit that is waiting on that department:
 *  - all labs done while 'awaiting_lab'  -> back to the doctor ('in_consultation') to review the results
 *  - prescription dispensed while 'awaiting_pharmacy' (and no labs pending) -> 'completed'
 */
export async function advanceVisit(visitId: number) {
  const [v] = await query<{ status: string; appointment_id: number | null }>("SELECT status, appointment_id FROM visits WHERE id = $1", [visitId]);
  if (!v) return;
  if (v.status === "awaiting_lab") {
    const pending = await query("SELECT id FROM lab_requests WHERE visit_id = $1 AND status IN ('requested','collected')", [visitId]);
    if (!pending.length) await query("UPDATE visits SET status = 'in_consultation' WHERE id = $1", [visitId]);
  } else if (v.status === "awaiting_pharmacy") {
    const waiting = await query("SELECT id FROM prescriptions WHERE visit_id = $1 AND sent_at IS NOT NULL AND dispensed_at IS NULL", [visitId]);
    if (!waiting.length) {
      await query("UPDATE visits SET status = 'completed', closed_at = NOW() WHERE id = $1", [visitId]);
      if (v.appointment_id) await query("UPDATE appointments SET status = 'completed' WHERE id = $1 AND status = 'booked'", [v.appointment_id]);
    }
  }
}
