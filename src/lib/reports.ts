import { query } from "./db";
import { addDaysISO } from "./api";
import { isValidDate, nowLagos } from "./slots";
import { MAX_REPORT_DAYS, type Count, type ReportData } from "./reports-types";

/** Reads ?from=&to= (YYYY-MM-DD). Defaults to the last 30 days; swaps reversed dates; caps the span. */
export function parseRange(params: URLSearchParams): { from: string; to: string; error?: string } {
  const today = nowLagos().date;
  let to = params.get("to") || today;
  let from = params.get("from") || addDaysISO(to, -29);
  if (!isValidDate(from) || !isValidDate(to)) return { from, to, error: "Choose valid dates" };
  if (from > to) [from, to] = [to, from];
  const days = (new Date(to + "T00:00:00Z").getTime() - new Date(from + "T00:00:00Z").getTime()) / 86400000 + 1;
  if (days > MAX_REPORT_DAYS) return { from, to, error: `Choose a range of at most ${MAX_REPORT_DAYS} days` };
  return { from, to };
}

const VALID = "v.visit_date BETWEEN $1 AND $2 AND v.status <> 'cancelled'";

async function counts(sql: string, from: string, to: string): Promise<Count[]> {
  const rows = await query<{ label: string | null; n: number }>(sql, [from, to]);
  return rows.map((r) => ({ label: r.label ?? "Unknown", n: r.n }));
}

export async function buildReport(from: string, to: string): Promise<ReportData> {
  const [t] = await query<{ visits: number; patients: number; completed: number; emergencies: number }>(
    `SELECT COUNT(*)::int AS visits, COUNT(DISTINCT v.patient_id)::int AS patients,
            COUNT(*) FILTER (WHERE v.status = 'completed')::int AS completed,
            COUNT(*) FILTER (WHERE v.type = 'emergency' OR v.priority = 'emergency')::int AS emergencies
     FROM visits v WHERE ${VALID}`,
    [from, to]
  );
  const [reg] = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM patients WHERE (created_at AT TIME ZONE 'Africa/Lagos')::date BETWEEN $1 AND $2", [from, to]);
  const [rx] = await query<{ sent: number; dispensed: number }>(
    `SELECT COUNT(*) FILTER (WHERE p.sent_at IS NOT NULL)::int AS sent, COUNT(*) FILTER (WHERE p.dispensed_at IS NOT NULL)::int AS dispensed
     FROM prescriptions p JOIN visits v ON v.id = p.visit_id WHERE ${VALID}`,
    [from, to]
  );
  const [labTotal] = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM lab_requests l JOIN visits v ON v.id = l.visit_id WHERE l.status <> 'cancelled' AND ${VALID}`,
    [from, to]
  );

  const perDayRows = await query<{ date: string; visits: number }>(
    `SELECT to_char(v.visit_date,'YYYY-MM-DD') AS date, COUNT(*)::int AS visits FROM visits v WHERE ${VALID} GROUP BY v.visit_date`,
    [from, to]
  );
  const byDay = new Map(perDayRows.map((r) => [r.date, r.visits]));
  const per_day: ReportData["per_day"] = [];
  for (let d = from; d <= to; d = addDaysISO(d, 1)) per_day.push({ date: d, visits: byDay.get(d) ?? 0 });

  const top_diagnoses = await query<{ code: string; description: string; n: number }>(
    `SELECT COALESCE(d.icd10_code,'') AS code, d.description, COUNT(*)::int AS n
     FROM diagnoses d JOIN visits v ON v.id = d.visit_id WHERE ${VALID}
     GROUP BY COALESCE(d.icd10_code,''), d.description ORDER BY n DESC, d.description LIMIT 10`,
    [from, to]
  );

  const by_category = await counts(`SELECT p.category AS label, COUNT(*)::int AS n FROM visits v JOIN patients p ON p.id = v.patient_id WHERE ${VALID} GROUP BY p.category ORDER BY n DESC`, from, to);
  const by_sex = await counts(`SELECT COALESCE(p.sex,'unknown') AS label, COUNT(*)::int AS n FROM visits v JOIN patients p ON p.id = v.patient_id WHERE ${VALID} GROUP BY COALESCE(p.sex,'unknown') ORDER BY n DESC`, from, to);
  const by_type = await counts(`SELECT v.type AS label, COUNT(*)::int AS n FROM visits v WHERE ${VALID} GROUP BY v.type ORDER BY n DESC`, from, to);
  const top_labs = await counts(
    `SELECT l.test_name AS label, COUNT(*)::int AS n FROM lab_requests l JOIN visits v ON v.id = l.visit_id WHERE l.status <> 'cancelled' AND ${VALID} GROUP BY l.test_name ORDER BY n DESC, l.test_name LIMIT 8`,
    from, to
  );
  const doctor_workload = await query<{ doctor: string; visits: number; completed: number }>(
    `SELECT d.name AS doctor, COUNT(*)::int AS visits, COUNT(*) FILTER (WHERE v.status = 'completed')::int AS completed
     FROM visits v JOIN users d ON d.id = v.doctor_id WHERE ${VALID} GROUP BY d.id, d.name ORDER BY visits DESC, d.name`,
    [from, to]
  );

  return {
    from, to,
    totals: { visits: t.visits, patients: t.patients, completed: t.completed, emergencies: t.emergencies, new_registrations: reg.n, prescriptions_sent: rx.sent, prescriptions_dispensed: rx.dispensed, lab_tests: labTotal.n },
    per_day, top_diagnoses, by_category, by_sex, by_type, doctor_workload, top_labs,
  };
}

/** CSV cell: quotes, and a leading apostrophe on values that spreadsheets would run as formulas. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Anonymised visit list (no names): one row per visit, for spreadsheets. */
export async function visitListCsv(from: string, to: string): Promise<string> {
  const rows = await query<{ visit_date: string; queue_no: number | null; patient_no: string; category: string; sex: string | null; type: string; priority: string; status: string; doctor: string | null; diagnosis: string | null }>(
    `SELECT to_char(v.visit_date,'YYYY-MM-DD') AS visit_date, v.queue_no, p.patient_no, p.category, p.sex, v.type, v.priority, v.status, d.name AS doctor,
            (SELECT string_agg(dx.description, '; ' ORDER BY dx.dx_type, dx.id) FROM diagnoses dx WHERE dx.visit_id = v.id) AS diagnosis
     FROM visits v JOIN patients p ON p.id = v.patient_id LEFT JOIN users d ON d.id = v.doctor_id
     WHERE ${VALID} ORDER BY v.visit_date, v.queue_no NULLS LAST, v.id`,
    [from, to]
  );
  return toCsv(
    ["Date", "Queue no", "Patient no", "Category", "Sex", "Visit type", "Priority", "Status", "Doctor", "Diagnosis"],
    rows.map((r) => [r.visit_date, r.queue_no, r.patient_no, r.category, r.sex, r.type, r.priority, r.status, r.doctor, r.diagnosis])
  );
}
