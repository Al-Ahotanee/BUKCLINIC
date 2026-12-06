import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { addDaysISO } from "@/lib/api";
import { isValidDate, nowLagos } from "@/lib/slots";
import { getVisit } from "@/lib/visits";
import { text } from "@/lib/consultation";
import { docNo, listVisitDocs } from "@/lib/documents";
import type { CertType, Urgency } from "@/lib/documents-types";

export const dynamic = "force-dynamic";

// Doctor/admin: certificates and referral letters issued for this visit.
export async function GET(_req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { error } = await requireRole("doctor", "admin");
  if (error) return error;
  const visitId = Number((await params).visitId);
  if (!Number.isInteger(visitId)) return fail("Visit not found", 404);
  return json({ documents: await listVisitDocs(visitId) });
}

type Body = {
  kind?: "certificate" | "referral";
  // certificate
  cert_type?: string;
  from_date?: string;
  days?: number | string;
  diagnosis_summary?: string;
  remarks?: string;
  // referral
  referred_to?: string;
  department?: string;
  reason?: string;
  clinical_summary?: string;
  urgency?: string;
};

// Doctor: issue a medical certificate or a referral letter for the visit.
export async function POST(req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { user, error } = await requireRole("doctor");
  if (error) return error;
  const visitId = Number((await params).visitId);
  const visit = await getVisit(visitId);
  if (!visit) return fail("Visit not found", 404);
  if (visit.status === "cancelled") return fail("This visit was cancelled", 409);
  if (visit.doctor_id && visit.doctor_id !== user!.id) return fail(`This visit is assigned to ${visit.doctor_name ?? "another doctor"}`, 409);

  const b = (await req.json().catch(() => ({}))) as Body;

  if (b.kind === "certificate") {
    const certType = (["sick_leave", "fitness", "rest"] as const).includes(b.cert_type as CertType) ? (b.cert_type as CertType) : null;
    if (!certType) return fail("Choose a certificate type");
    const from = text(b.from_date, 10) || nowLagos().date;
    if (!isValidDate(from)) return fail("Choose a valid start date");
    let days: number | null = null;
    let to: string | null = null;
    if (certType !== "fitness") {
      days = Math.round(Number(b.days));
      if (!Number.isFinite(days) || days < 1 || days > 90) return fail("Number of days must be between 1 and 90");
      to = addDaysISO(from, days - 1);
    }
    const dxRows = await query<{ description: string }>("SELECT description FROM diagnoses WHERE visit_id = $1 ORDER BY dx_type, id", [visitId]);
    const summary = text(b.diagnosis_summary, 500) || dxRows.map((d) => d.description).join("; ") || null;
    const remarks = text(b.remarks, 800) || null;

    const tmp = `TMP-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const [row] = await query<{ id: number }>(
      `INSERT INTO medical_certificates (cert_no, visit_id, patient_id, doctor_id, cert_type, diagnosis_summary, remarks, from_date, to_date, days)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [tmp, visitId, visit.patient_id, user!.id, certType, summary, remarks, from, to, days]
    );
    const certNo = docNo("MC", row.id);
    await query("UPDATE medical_certificates SET cert_no = $1 WHERE id = $2", [certNo, row.id]);
    await audit(user!, "certificate_issued", "visit", visitId, `${certNo} ${certType}`);
    return json({ ok: true, kind: "certificate", id: row.id, no: certNo });
  }

  if (b.kind === "referral") {
    const referredTo = text(b.referred_to, 200);
    const reason = text(b.reason, 1000);
    if (!referredTo) return fail("Enter the hospital or clinic you are referring to");
    if (!reason) return fail("Enter the reason for referral");
    const urgency: Urgency = (["routine", "urgent", "emergency"] as const).includes(b.urgency as Urgency) ? (b.urgency as Urgency) : "routine";

    let summary = text(b.clinical_summary, 2000);
    if (!summary) {
      // Default: the saved notes of this consultation.
      const [rec] = await query<{ chief_complaint: string | null; history: string | null; examination: string | null; diagnosis: string | null; treatment_plan: string | null }>(
        "SELECT chief_complaint, history, examination, diagnosis, treatment_plan FROM consultation_records WHERE visit_id = $1",
        [visitId]
      );
      if (rec) {
        summary = [
          rec.chief_complaint && `Complaint: ${rec.chief_complaint}`,
          rec.history && `History: ${rec.history}`,
          rec.examination && `Examination: ${rec.examination}`,
          rec.diagnosis && `Diagnosis: ${rec.diagnosis}`,
          rec.treatment_plan && `Treatment so far: ${rec.treatment_plan}`,
        ].filter(Boolean).join("\n").slice(0, 2000);
      }
    }

    const tmp = `TMP-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const [row] = await query<{ id: number }>(
      `INSERT INTO referrals (ref_no, visit_id, patient_id, doctor_id, referred_to, department, reason, clinical_summary, urgency)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [tmp, visitId, visit.patient_id, user!.id, referredTo, text(b.department, 100) || null, reason, summary || null, urgency]
    );
    const refNo = docNo("REF", row.id);
    await query("UPDATE referrals SET ref_no = $1 WHERE id = $2", [refNo, row.id]);
    await audit(user!, "referral_issued", "visit", visitId, `${refNo} to ${referredTo}`);
    return json({ ok: true, kind: "referral", id: row.id, no: refNo });
  }

  return fail("Choose certificate or referral");
}
