// Shared (client + server safe) types for admin reports and the audit log viewer.

export type Count = { label: string; n: number };

export type ReportData = {
  from: string;
  to: string;
  totals: { visits: number; patients: number; completed: number; emergencies: number; new_registrations: number; prescriptions_sent: number; prescriptions_dispensed: number; lab_tests: number };
  per_day: Array<{ date: string; visits: number }>;
  top_diagnoses: Array<{ code: string; description: string; n: number }>;
  by_category: Count[];
  by_sex: Count[];
  by_type: Count[];
  doctor_workload: Array<{ doctor: string; visits: number; completed: number }>;
  top_labs: Count[];
};

export type AuditRow = {
  id: number;
  user_name: string | null;
  role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string | null;
  created_at: string;
};

export type AuditPage = { rows: AuditRow[]; next_before: number | null; actions: string[] };

export const MAX_REPORT_DAYS = 366;
