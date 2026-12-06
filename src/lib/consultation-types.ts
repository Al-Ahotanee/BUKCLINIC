// Shared (client + server safe) types for the visit-based consultation.
import type { ConsultationRecord, PrescriptionData } from "./records-types";
import type { Triage, Visit } from "./visits-types";

export type DiagnosisItem = { icd10_code: string | null; description: string; dx_type: "primary" | "secondary" };
export type Icd10 = { code: string; description: string; category: string | null };

export type LabRequestRow = {
  id: number;
  test_name: string;
  category: string | null;
  priority: "routine" | "urgent";
  status: "requested" | "collected" | "completed" | "cancelled";
  clinical_note: string | null;
  requested_at: string;
  result_text: string | null;
  result_value: string | null;
  unit: string | null;
  reference_range: string | null;
  flag: "normal" | "high" | "low" | "critical" | null;
  resulted_at: string | null;
};

export type ConsultationPatient = {
  id: number;
  patient_no: string;
  name: string;
  sex: "male" | "female" | null;
  date_of_birth: string | null;
  blood_group: string | null;
  genotype: string | null;
  allergies: string | null;
  chronic_conditions: string | null;
  phone: string | null;
};

export type ConsultationData = {
  visit: Visit;
  patient: ConsultationPatient;
  triage: Triage | null;
  record: ConsultationRecord;
  diagnoses: DiagnosisItem[];
  prescription: (PrescriptionData & { dispensed_at: string | null }) | null;
  labs: LabRequestRow[];
};

export const LAB_TEST_GROUPS: Record<string, string[]> = {
  Haematology: ["Full blood count (FBC)", "Packed cell volume (PCV)", "ESR", "Blood group & Rh", "Genotype"],
  "Malaria & infection": ["Malaria parasite (MP) test", "Widal test", "Urinalysis", "Urine microscopy, culture & sensitivity", "Stool microscopy", "HIV screening", "Hepatitis B surface antigen"],
  Chemistry: ["Fasting blood sugar", "Random blood sugar", "Urea, electrolytes & creatinine", "Liver function tests", "Lipid profile"],
  Other: ["Pregnancy test (urine)", "Sputum AFB", "Chest X-ray", "Abdominal ultrasound"],
};
export const LAB_TEST_CATEGORY = (name: string): string | null => Object.entries(LAB_TEST_GROUPS).find(([, t]) => t.includes(name))?.[0] ?? null;
