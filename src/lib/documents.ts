import { query } from "./db";
import { isoTs } from "./prescriptions";
import type { PrescriptionDoc } from "./records-types";
import { parseItems } from "./prescriptions";
import type { CertificateDoc, ReferralDoc, VisitDocSummary } from "./documents-types";
import { CERT_LABEL } from "./documents-types";

/** Document number such as MC-2612-00007 (type, year+month, zero-padded row id). */
export function docNo(prefix: string, id: number): string {
  const d = new Date();
  const yy = String(d.getUTCFullYear()).slice(2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${prefix}-${yy}${mm}-${String(id).padStart(5, "0")}`;
}

type WithOwner<T> = { doc: T; patient_user_id: number | null; doctor_id: number | null };

const PATIENT_COLS = `trim(p.first_name || ' ' || p.last_name) AS patient_name, p.patient_no, p.id_no, p.sex,
  to_char(p.date_of_birth,'YYYY-MM-DD') AS date_of_birth, p.user_id AS patient_user_id`;

export async function loadCertificate(id: number): Promise<WithOwner<CertificateDoc> | null> {
  const rows = await query<CertificateDoc & { patient_user_id: number | null; doctor_id: number | null }>(
    `SELECT c.id, c.cert_no, c.cert_type, c.visit_id, c.doctor_id, to_char(v.visit_date,'YYYY-MM-DD') AS visit_date,
            ${PATIENT_COLS}, COALESCE(d.name, 'Medical Officer') AS doctor_name, d.specialization, c.diagnosis_summary, c.remarks,
            to_char(c.from_date,'YYYY-MM-DD') AS from_date, to_char(c.to_date,'YYYY-MM-DD') AS to_date, c.days, c.issued_at::text AS issued_at
     FROM medical_certificates c
     JOIN patients p ON p.id = c.patient_id
     LEFT JOIN users d ON d.id = c.doctor_id
     LEFT JOIN visits v ON v.id = c.visit_id
     WHERE c.id = $1`,
    [id]
  );
  const r = rows[0];
  if (!r) return null;
  const { patient_user_id, doctor_id, ...doc } = r;
  return { doc: { ...doc, issued_at: isoTs(doc.issued_at) }, patient_user_id, doctor_id };
}

export async function loadReferral(id: number): Promise<WithOwner<ReferralDoc> | null> {
  const rows = await query<ReferralDoc & { patient_user_id: number | null; doctor_id: number | null }>(
    `SELECT r.id, r.ref_no, r.visit_id, r.doctor_id, to_char(v.visit_date,'YYYY-MM-DD') AS visit_date,
            ${PATIENT_COLS}, p.allergies, COALESCE(d.name, 'Medical Officer') AS doctor_name, d.specialization,
            r.referred_to, r.department, r.reason, r.clinical_summary, r.urgency, r.issued_at::text AS issued_at
     FROM referrals r
     JOIN patients p ON p.id = r.patient_id
     LEFT JOIN users d ON d.id = r.doctor_id
     LEFT JOIN visits v ON v.id = r.visit_id
     WHERE r.id = $1`,
    [id]
  );
  const r = rows[0];
  if (!r) return null;
  const { patient_user_id, doctor_id, ...doc } = r;
  return { doc: { ...doc, issued_at: isoTs(doc.issued_at) }, patient_user_id, doctor_id };
}

/** Certificates and referral letters already issued for a visit, newest first. */
export async function listVisitDocs(visitId: number): Promise<VisitDocSummary[]> {
  const certs = await query<{ id: number; cert_no: string; cert_type: keyof typeof CERT_LABEL; issued_at: string }>(
    "SELECT id, cert_no, cert_type, issued_at::text AS issued_at FROM medical_certificates WHERE visit_id = $1",
    [visitId]
  );
  const refs = await query<{ id: number; ref_no: string; referred_to: string; issued_at: string }>(
    "SELECT id, ref_no, referred_to, issued_at::text AS issued_at FROM referrals WHERE visit_id = $1",
    [visitId]
  );
  const all: VisitDocSummary[] = [
    ...certs.map((c) => ({ kind: "certificate" as const, id: c.id, no: c.cert_no, title: CERT_LABEL[c.cert_type] ?? "Medical certificate", issued_at: isoTs(c.issued_at) })),
    ...refs.map((r) => ({ kind: "referral" as const, id: r.id, no: r.ref_no, title: `Referral to ${r.referred_to}`, issued_at: isoTs(r.issued_at) })),
  ];
  return all.sort((a, b) => b.issued_at.localeCompare(a.issued_at));
}

type VisitRxRow = {
  id: number;
  visit_id: number;
  rx_no: string;
  items: unknown;
  instructions: string | null;
  sent_at: string | null;
  updated_at: string;
  doctor_id: number | null;
  visit_date: string;
  patient_name: string;
  id_no: string | null;
  patient_no: string;
  patient_user_id: number | null;
  allergies: string | null;
  doctor_name: string | null;
  specialization: string | null;
  diagnosis: string | null;
  advice: string | null;
  follow_up_date: string | null;
};

/** Printable prescription for a clinic visit (walk-in or appointment-linked). `null` if none was written yet. */
export async function loadVisitPrescription(visitId: number): Promise<{ doc: PrescriptionDoc; patient_user_id: number | null; doctor_id: number | null } | null> {
  const rows = await query<VisitRxRow>(
    `SELECT rx.id, rx.visit_id, rx.rx_no, rx.items, rx.instructions, rx.sent_at::text AS sent_at, rx.updated_at::text AS updated_at,
            v.doctor_id, to_char(v.visit_date,'YYYY-MM-DD') AS visit_date,
            trim(p.first_name || ' ' || p.last_name) AS patient_name, p.id_no, p.patient_no, p.user_id AS patient_user_id,
            COALESCE(NULLIF(r.allergies,''), p.allergies) AS allergies, d.name AS doctor_name, d.specialization,
            r.diagnosis, r.advice, to_char(r.follow_up_date,'YYYY-MM-DD') AS follow_up_date
     FROM prescriptions rx
     JOIN visits v ON v.id = rx.visit_id
     JOIN patients p ON p.id = v.patient_id
     LEFT JOIN users d ON d.id = v.doctor_id
     LEFT JOIN consultation_records r ON r.visit_id = rx.visit_id
     WHERE rx.visit_id = $1`,
    [visitId]
  );
  const r = rows[0];
  if (!r) return null;
  return {
    patient_user_id: r.patient_user_id,
    doctor_id: r.doctor_id,
    doc: {
      appointment_id: 0,
      rx_no: r.rx_no,
      issued_at: isoTs(r.sent_at ?? r.updated_at),
      consultation_date: r.visit_date,
      patient_name: r.patient_name,
      matric_no: r.id_no || r.patient_no,
      doctor_name: r.doctor_name ?? "Medical Officer",
      specialization: r.specialization,
      allergies: r.allergies ?? "",
      diagnosis: r.diagnosis ?? "",
      items: parseItems(r.items),
      instructions: r.instructions ?? "",
      advice: r.advice ?? "",
      follow_up_date: r.follow_up_date,
      draft: !r.sent_at,
    },
  };
}
