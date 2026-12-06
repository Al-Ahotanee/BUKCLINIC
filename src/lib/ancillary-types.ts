// Shared types for the laboratory worklist and the pharmacy dispensing queue.
import type { RxItem } from "./records-types";

export type LabWorkItem = {
  id: number;
  visit_id: number;
  test_name: string;
  category: string | null;
  priority: "routine" | "urgent";
  status: "requested" | "collected" | "completed" | "cancelled";
  clinical_note: string | null;
  requested_time: string; // HH:MM Africa/Lagos
  requested_by_name: string | null;
  patient_id: number;
  patient_no: string;
  patient_name: string;
  sex: "male" | "female" | null;
  date_of_birth: string | null;
  result_value: string | null;
  unit: string | null;
  reference_range: string | null;
  flag: "normal" | "high" | "low" | "critical" | null;
  result_text: string | null;
  resulted_time: string | null;
};

export type PharmacyItem = {
  id: number;
  visit_id: number;
  rx_no: string;
  items: RxItem[];
  instructions: string | null;
  sent_time: string;
  dispensed_at: string | null;
  dispense_note: string | null;
  patient_no: string;
  patient_name: string;
  allergies: string | null;
  doctor_name: string | null;
  queue_no: number | null;
  diagnosis: string | null;
};

export const LAB_FLAGS = ["normal", "high", "low", "critical"] as const;
