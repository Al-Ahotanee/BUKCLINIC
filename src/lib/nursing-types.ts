// Shared (client + server safe) types for nursing notes and the follow-up list.
export const NOTE_TYPES = ["observation", "procedure", "medication_given", "education", "other"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];
export const NOTE_TYPE_LABEL: Record<NoteType, string> = {
  observation: "Observation",
  procedure: "Procedure (injection, dressing…)",
  medication_given: "Medication given",
  education: "Health education",
  other: "Other",
};

export type NursingNote = { id: number; note_type: NoteType; note: string; nurse_name: string | null; created_at: string };

export type FollowUp = {
  visit_id: number;
  patient_id: number;
  patient_no: string;
  patient_name: string;
  phone: string | null;
  follow_up_date: string; // YYYY-MM-DD
  days_from_today: number; // negative = overdue
  diagnosis: string | null;
  doctor_name: string | null;
};
