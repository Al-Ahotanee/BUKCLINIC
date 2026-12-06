import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { isValidDate } from "@/lib/slots";
import { getVisit } from "@/lib/visits";
import { loadConsultation, statusAfterConsultation, text } from "@/lib/consultation";
import type { ConsultationRecord, RxItem } from "@/lib/records-types";
import type { DiagnosisItem } from "@/lib/consultation-types";
import type { VisitStatus } from "@/lib/visits-types";

export const dynamic = "force-dynamic";

// Doctor/admin: the full consultation (visit, patient, triage, record, diagnoses, prescription, labs).
export async function GET(_req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { user, error } = await requireRole("doctor", "admin");
  if (error) return error;
  const data = await loadConsultation(Number((await params).visitId));
  if (!data) return fail("Visit not found", 404);
  await audit(user!, "view", "consultation", data.visit.id);
  return json(data);
}

type Body = {
  record?: Partial<Record<keyof ConsultationRecord, unknown>>;
  diagnoses?: unknown;
  prescription?: { items?: unknown; instructions?: unknown };
  send_prescription?: boolean;
  finish?: boolean;
};

// Doctor: save the consultation. send_prescription releases it to pharmacy (and the patient portal); finish closes the doctor's part.
export async function PUT(req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { user, error } = await requireRole("doctor");
  if (error) return error;
  const visitId = Number((await params).visitId);
  const visit = await getVisit(visitId);
  if (!visit) return fail("Visit not found", 404);
  if (visit.status === "completed" || visit.status === "cancelled") return fail(`This visit is already ${visit.status}`, 409);
  if (visit.doctor_id && visit.doctor_id !== user!.id) return fail(`This visit is assigned to ${visit.doctor_name ?? "another doctor"}`, 409);

  const b = (await req.json().catch(() => ({}))) as Body;
  const r = b.record ?? {};
  const followUp = typeof r.follow_up_date === "string" && r.follow_up_date ? r.follow_up_date : null;
  if (followUp && !isValidDate(followUp)) return fail("Choose a valid follow-up date");

  // Diagnoses: replace the stored list only when the request actually provides one
  // (UAT finding F-02 — a follow-up PUT that omits `diagnoses` keeps the stored list).
  const diagnosesProvided = Array.isArray(b.diagnoses);
  let dx: DiagnosisItem[] = (diagnosesProvided ? (b.diagnoses as unknown[]) : [])
    .slice(0, 10)
    .map((x, i) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return { icd10_code: text(o.icd10_code, 12) || null, description: text(o.description, 300), dx_type: (i === 0 ? "primary" : "secondary") as "primary" | "secondary" };
    })
    .filter((d) => d.description);
  if (!diagnosesProvided) {
    const stored = await query<DiagnosisItem>(
      "SELECT icd10_code, description, dx_type FROM diagnoses WHERE visit_id = $1 ORDER BY (dx_type = 'primary') DESC, id",
      [visitId]
    );
    if (stored.length) dx = stored;
  }

  const items: RxItem[] = (Array.isArray(b.prescription?.items) ? (b.prescription!.items as unknown[]) : [])
    .slice(0, 20)
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return { drug: text(o.drug, 120), dosage: text(o.dosage, 80), frequency: text(o.frequency, 80), duration: text(o.duration, 80), instructions: text(o.instructions, 200) };
    })
    .filter((i) => i.drug);
  const rxInstructions = text(b.prescription?.instructions, 1000);

  const diagnosisText = dx.length ? dx.map((d) => (d.icd10_code ? `${d.description} (${d.icd10_code})` : d.description)).join("; ") : text(r.diagnosis, 1000);
  if (b.send_prescription) {
    if (!diagnosisText) return fail("Add a diagnosis before sending the prescription");
    if (items.length === 0) return fail("Add at least one medicine before sending the prescription");
  }
  if (b.finish && !diagnosisText) return fail("Add a diagnosis before finishing the consultation");

  const [pat] = await query<{ user_id: number | null }>("SELECT user_id FROM patients WHERE id = $1", [visit.patient_id]);

  await query(
    `INSERT INTO consultation_records
       (visit_id, patient_id, appointment_id, doctor_id, student_id, chief_complaint, history, allergies, bp, temperature, pulse, weight,
        examination, diagnosis, treatment_plan, advice, follow_up_date, private_notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     ON CONFLICT (visit_id) DO UPDATE SET
       chief_complaint = EXCLUDED.chief_complaint, history = EXCLUDED.history, allergies = EXCLUDED.allergies, bp = EXCLUDED.bp,
       temperature = EXCLUDED.temperature, pulse = EXCLUDED.pulse, weight = EXCLUDED.weight, examination = EXCLUDED.examination,
       diagnosis = EXCLUDED.diagnosis, treatment_plan = EXCLUDED.treatment_plan, advice = EXCLUDED.advice,
       follow_up_date = EXCLUDED.follow_up_date, private_notes = EXCLUDED.private_notes, doctor_id = EXCLUDED.doctor_id, updated_at = NOW()`,
    [
      visitId, visit.patient_id, null, user!.id, pat?.user_id ?? null,
      text(r.chief_complaint, 2000), text(r.history, 3000), text(r.allergies, 500),
      text(r.bp, 40), text(r.temperature, 40), text(r.pulse, 40), text(r.weight, 40),
      text(r.examination, 3000), diagnosisText, text(r.treatment_plan, 3000), text(r.advice, 2000), followUp, text(r.private_notes, 3000),
    ]
  );

  // Diagnoses: replace the stored list only when the request provided one; otherwise keep it.
  if (diagnosesProvided) {
    await query("DELETE FROM diagnoses WHERE visit_id = $1", [visitId]);
    for (const d of dx) {
      await query("INSERT INTO diagnoses (visit_id, patient_id, icd10_code, description, dx_type, created_by) VALUES ($1,$2,$3,$4,$5,$6)", [
        visitId, visit.patient_id, d.icd10_code, d.description, d.dx_type, user!.id,
      ]);
    }
  }

  // Prescription
  const [existing] = await query<{ rx_no: string; sent_at: string | null }>("SELECT rx_no, sent_at::text AS sent_at FROM prescriptions WHERE visit_id = $1", [visitId]);
  if (items.length > 0 || rxInstructions || existing) {
    const rxNo = existing?.rx_no ?? `RXV-${new Date().toISOString().slice(2, 4)}${new Date().toISOString().slice(5, 7)}-${String(visitId).padStart(5, "0")}`;
    await query(
      `INSERT INTO prescriptions (visit_id, appointment_id, rx_no, items, instructions) VALUES ($1,NULL,$2,$3::jsonb,$4)
       ON CONFLICT (visit_id) DO UPDATE SET items = EXCLUDED.items, instructions = EXCLUDED.instructions, updated_at = NOW()`,
      [visitId, rxNo, JSON.stringify(items), rxInstructions]
    );
    if (b.send_prescription && !existing?.sent_at) {
      await query("UPDATE prescriptions SET sent_at = NOW() WHERE visit_id = $1", [visitId]);
      if (pat?.user_id) {
        await query("INSERT INTO messages (sender_id, receiver_id, body) VALUES ($1,$2,$3)", [
          user!.id, pat.user_id, `Your prescription (${rxNo}) from today's visit is ready at the clinic pharmacy.`,
        ]);
      }
      await audit(user!, "prescription_sent", "visit", visitId, rxNo);
    }
  }

  // Status
  let status: VisitStatus = visit.status === "registered" || visit.status === "triage" || visit.status === "waiting_doctor" ? "in_consultation" : visit.status;
  if (b.finish) status = await statusAfterConsultation(visitId);
  await query(
    `UPDATE visits SET status = $1, doctor_id = $2, closed_at = CASE WHEN $1 = 'completed' THEN NOW() ELSE closed_at END WHERE id = $3`,
    [status, user!.id, visitId]
  );
  if (status === "completed" && visit.appointment_id) {
    await query("UPDATE appointments SET status = 'completed' WHERE id = $1 AND status = 'booked'", [visit.appointment_id]);
  }
  await audit(user!, b.finish ? "consultation_finished" : "consultation_saved", "visit", visitId, status);
  return json({ ok: true, status, consultation: await loadConsultation(visitId) });
}
