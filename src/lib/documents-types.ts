// Shared (client + server safe) types for printable clinic documents: medical certificates and referral letters.

export type CertType = "sick_leave" | "fitness" | "rest";
export const CERT_LABEL: Record<CertType, string> = {
  sick_leave: "Sick leave certificate",
  fitness: "Certificate of fitness",
  rest: "Rest / excuse duty certificate",
};

export type Urgency = "routine" | "urgent" | "emergency";
export const URGENCY_LABEL: Record<Urgency, string> = { routine: "Routine", urgent: "Urgent", emergency: "Emergency" };

type DocPatient = {
  patient_name: string;
  patient_no: string;
  id_no: string | null;
  sex: "male" | "female" | null;
  date_of_birth: string | null;
};

/** Everything the printable certificate shows. Never contains private notes. */
export type CertificateDoc = DocPatient & {
  id: number;
  cert_no: string;
  cert_type: CertType;
  visit_id: number | null;
  visit_date: string | null;
  doctor_name: string;
  specialization: string | null;
  diagnosis_summary: string | null;
  remarks: string | null;
  from_date: string | null;
  to_date: string | null;
  days: number | null;
  issued_at: string;
};

/** Everything the printable referral letter shows. */
export type ReferralDoc = DocPatient & {
  id: number;
  ref_no: string;
  visit_id: number | null;
  visit_date: string | null;
  doctor_name: string;
  specialization: string | null;
  referred_to: string;
  department: string | null;
  reason: string;
  clinical_summary: string | null;
  urgency: Urgency;
  allergies: string | null;
  issued_at: string;
};

/** One line in a visit's document list. */
export type VisitDocSummary = {
  kind: "certificate" | "referral";
  id: number;
  no: string;
  title: string;
  issued_at: string;
};

export const REFERRAL_DEPARTMENTS = [
  "Medicine", "Surgery", "Obstetrics & Gynaecology", "Paediatrics", "Orthopaedics", "Ophthalmology (Eye)", "ENT",
  "Dental", "Psychiatry", "Dermatology", "Radiology", "Physiotherapy", "Other",
] as const;
