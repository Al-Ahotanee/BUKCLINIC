// Shared (client + server safe) types for the patient chart (medical record) and the patient portal.
import type { RxItem } from "./records-types";
import type { Patient } from "./patients-types";

export type ChartDiagnosis = { icd10_code: string | null; description: string; dx_type: "primary" | "secondary" };

export type ChartVitals = {
  bp_systolic: number | null;
  bp_diastolic: number | null;
  temperature: number | null;
  pulse: number | null;
  resp_rate: number | null;
  spo2: number | null;
  weight: number | null;
  height: number | null;
  pain_score: number | null;
};

export type ChartLab = {
  id: number;
  test_name: string;
  status: "requested" | "collected" | "completed";
  result_value: string | null;
  unit: string | null;
  reference_range: string | null;
  flag: "normal" | "high" | "low" | "critical" | null;
  result_text: string | null;
  resulted_at: string | null;
};

export type ChartNursingNote = {
  note_type: "observation" | "procedure" | "medication_given" | "education" | "other" | string;
  note: string;
  created_by_name: string | null;
  created_at: string;
};

export type ChartVisit = {
  id: number;
  visit_date: string;
  type: string;
  status: string;
  doctor_name: string | null;
  complaint: string | null;
  diagnoses: ChartDiagnosis[];
  vitals: ChartVitals | null;
  /** Only sent to clinical staff. */
  history: string | null;
  examination: string | null;
  treatment_plan: string | null;
  advice: string | null;
  follow_up_date: string | null;
  prescription: { rx_no: string; items: RxItem[]; instructions: string; dispensed: boolean } | null;
  labs: ChartLab[];
  /** Only sent to clinical staff (nursing notes are never shown to patients). */
  nursing_notes: ChartNursingNote[];
};

export type ChartImmunization = {
  id: number;
  vaccine: string;
  dose: string | null;
  date_given: string;
  batch_no: string | null;
  next_due: string | null;
  notes: string | null;
  given_by_name: string | null;
};

export type ChartDocument = { kind: "certificate" | "referral"; id: number; no: string; title: string; issued_at: string; visit_id: number | null };

export type PatientChartData = {
  audience: "staff" | "patient";
  patient: Patient;
  visits: ChartVisit[];
  immunizations: ChartImmunization[];
  documents: ChartDocument[];
};

export const COMMON_VACCINES = [
  "BCG", "Hepatitis B", "Tetanus toxoid (TT)", "Yellow fever", "Meningitis (MenACWY)", "Typhoid", "COVID-19", "HPV", "Polio (OPV/IPV)",
  "Measles / MMR", "Influenza", "Rabies",
] as const;
