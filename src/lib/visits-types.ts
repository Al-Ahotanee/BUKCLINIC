// Shared (client + server safe) visit, queue and triage types.
export type VisitStatus = "registered" | "triage" | "waiting_doctor" | "in_consultation" | "awaiting_lab" | "awaiting_pharmacy" | "completed" | "cancelled";
export type VisitPriority = "routine" | "urgent" | "emergency";
export type VisitType = "walk_in" | "appointment" | "follow_up" | "emergency";

export const VISIT_STATUSES: VisitStatus[] = ["registered", "triage", "waiting_doctor", "in_consultation", "awaiting_lab", "awaiting_pharmacy", "completed", "cancelled"];
export const OPEN_STATUSES: VisitStatus[] = ["registered", "triage", "waiting_doctor", "in_consultation", "awaiting_lab", "awaiting_pharmacy"];

export const STATUS_LABEL: Record<VisitStatus, string> = {
  registered: "Checked in",
  triage: "In triage",
  waiting_doctor: "Waiting for doctor",
  in_consultation: "With doctor",
  awaiting_lab: "At laboratory",
  awaiting_pharmacy: "At pharmacy",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const PRIORITY_LABEL: Record<VisitPriority, string> = { routine: "Routine", urgent: "Urgent", emergency: "Emergency" };
export const TYPE_LABEL: Record<VisitType, string> = { walk_in: "Walk-in", appointment: "Appointment", follow_up: "Follow-up", emergency: "Emergency" };

export type Visit = {
  id: number;
  patient_id: number;
  patient_no: string;
  patient_name: string;
  sex: "male" | "female" | null;
  date_of_birth: string | null;
  allergies: string | null;
  appointment_id: number | null;
  doctor_id: number | null;
  doctor_name: string | null;
  visit_date: string;
  queue_no: number | null;
  type: VisitType;
  priority: VisitPriority;
  status: VisitStatus;
  complaint: string | null;
  arrived: string; // HH:MM Africa/Lagos
  triaged: boolean;
};

export type ExpectedAppointment = {
  appointment_id: number;
  time: string;
  reason: string | null;
  doctor_id: number;
  doctor_name: string;
  patient_id: number;
  patient_no: string;
  patient_name: string;
};

export type Triage = {
  visit_id: number;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  temperature: number | null;
  pulse: number | null;
  resp_rate: number | null;
  spo2: number | null;
  weight: number | null;
  height: number | null;
  pain_score: number | null;
  notes: string | null;
};

export const TRIAGE_FIELDS = ["bp_systolic", "bp_diastolic", "temperature", "pulse", "resp_rate", "spo2", "weight", "height", "pain_score"] as const;

export function bmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}
export function bmiCategory(v: number | null): string {
  if (v == null) return "";
  if (v < 18.5) return "Underweight";
  if (v < 25) return "Normal";
  if (v < 30) return "Overweight";
  return "Obese";
}

/** Plain-language warnings for abnormal adult vital signs (a nursing aid, not a diagnosis). */
export function vitalFlags(t: Partial<Triage>): string[] {
  const f: string[] = [];
  if (t.bp_systolic != null && t.bp_diastolic != null) {
    if (t.bp_systolic >= 180 || t.bp_diastolic >= 120) f.push("Blood pressure very high");
    else if (t.bp_systolic >= 140 || t.bp_diastolic >= 90) f.push("Blood pressure high");
    else if (t.bp_systolic < 90 || t.bp_diastolic < 60) f.push("Blood pressure low");
  }
  if (t.temperature != null) {
    if (t.temperature >= 39) f.push("High fever");
    else if (t.temperature >= 37.5) f.push("Fever");
    else if (t.temperature < 35.5) f.push("Low temperature");
  }
  if (t.pulse != null && (t.pulse > 100 || t.pulse < 60)) f.push(t.pulse > 100 ? "Fast pulse" : "Slow pulse");
  if (t.resp_rate != null && (t.resp_rate > 20 || t.resp_rate < 12)) f.push(t.resp_rate > 20 ? "Fast breathing" : "Slow breathing");
  if (t.spo2 != null && t.spo2 < 95) f.push(t.spo2 < 90 ? "Oxygen level critically low" : "Oxygen level low");
  if (t.pain_score != null && t.pain_score >= 7) f.push("Severe pain");
  return f;
}
