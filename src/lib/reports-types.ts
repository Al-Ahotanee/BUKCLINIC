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
  /** Average waiting times in minutes (null when there is no data). */
  wait_times: { triage_min: number | null; triage_n: number; doctor_min: number | null; doctor_n: number; total_min: number | null; total_n: number };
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

/** Revenue report: payments collected in a range (by method and day) plus invoiced totals and what is still outstanding now. */
export type RevenueData = {
  from: string;
  to: string;
  totals: {
    payments: number; // number of payments received
    collected: number; // total money received
    cash: number;
    pos: number;
    transfer: number;
    invoices: number; // invoices raised (non-void)
    invoiced: number; // sum of invoice totals (non-void, after discount)
    discounts: number;
    waived: number; // count of invoices waived in the range
  };
  per_day: Array<{ date: string; collected: number; cash: number; pos: number; transfer: number }>;
  outstanding: { invoices: number; amount: number }; // current open/partial invoices
};
