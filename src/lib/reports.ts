import { query } from "./db";
import { addDaysISO } from "./api";
import { isValidDate, nowLagos } from "./slots";
import { MAX_REPORT_DAYS, type Count, type ReportData, type RevenueData } from "./reports-types";

/** Reads ?from=&to= (YYYY-MM-DD). Defaults to the last 30 days; rejects reversed ranges; caps the span. */
export function parseRange(params: URLSearchParams): { from: string; to: string; error?: string } {
  const today = nowLagos().date;
  let to = params.get("to") || today;
  let from = params.get("from") || addDaysISO(to, -29);
  if (!isValidDate(from) || !isValidDate(to)) return { from, to, error: "Choose valid dates" };
  // UAT finding F-05: a reversed range is rejected with a clear message instead of being swapped silently.
  if (from > to) return { from, to, error: "Choose a valid range: the start date must not be after the end date" };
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

  const wait_times = await waitTimes(from, to);

  return {
    from, to,
    totals: { visits: t.visits, patients: t.patients, completed: t.completed, emergencies: t.emergencies, new_registrations: reg.n, prescriptions_sent: rx.sent, prescriptions_dispensed: rx.dispensed, lab_tests: labTotal.n },
    per_day, top_diagnoses, by_category, by_sex, by_type, doctor_workload, top_labs, wait_times,
  };
}

/** Average waiting times in minutes: check-in -> triage, triage -> doctor, check-in -> completion. */
async function waitTimes(from: string, to: string): Promise<ReportData["wait_times"]> {
  const [tri] = await query<{ avg: number | null; n: number }>(
    `SELECT AVG(EXTRACT(EPOCH FROM (t.recorded_at - v.created_at)) / 60)::float AS avg, COUNT(*)::int AS n
     FROM visits v JOIN triage t ON t.visit_id = v.id
     WHERE ${VALID} AND t.recorded_at >= v.created_at`,
    [from, to]
  );
  const [doc] = await query<{ avg: number | null; n: number }>(
    `SELECT AVG(EXTRACT(EPOCH FROM (c.created_at - COALESCE(t.recorded_at, v.created_at))) / 60)::float AS avg, COUNT(*)::int AS n
     FROM visits v JOIN consultation_records c ON c.visit_id = v.id LEFT JOIN triage t ON t.visit_id = v.id
     WHERE ${VALID} AND c.created_at >= COALESCE(t.recorded_at, v.created_at)`,
    [from, to]
  );
  const [tot] = await query<{ avg: number | null; n: number }>(
    `SELECT AVG(EXTRACT(EPOCH FROM (v.closed_at - v.created_at)) / 60)::float AS avg, COUNT(*)::int AS n
     FROM visits v
     WHERE v.visit_date BETWEEN $1 AND $2 AND v.status <> 'cancelled' AND v.closed_at IS NOT NULL AND v.closed_at >= v.created_at`,
    [from, to]
  );
  return {
    triage_min: tri.avg != null ? Math.round(tri.avg * 10) / 10 : null,
    triage_n: tri.n,
    doctor_min: doc.avg != null ? Math.round(doc.avg * 10) / 10 : null,
    doctor_n: doc.n,
    total_min: tot.avg != null ? Math.round(tot.avg * 10) / 10 : null,
    total_n: tot.n,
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

/* ------------------------------ Revenue ------------------------------ */

const PAY_LAGOS = "(pm.created_at AT TIME ZONE 'Africa/Lagos')::date";
const INV_LAGOS = "(i.created_at AT TIME ZONE 'Africa/Lagos')::date";

/** Payments collected per day and method, invoices raised, and the money still outstanding right now. */
export async function buildRevenue(from: string, to: string): Promise<RevenueData> {
  const [t] = await query<{ payments: number; collected: number; cash: number; pos: number; transfer: number }>(
    `SELECT COUNT(*)::int AS payments, COALESCE(SUM(pm.amount),0)::float8 AS collected,
            COALESCE(SUM(pm.amount) FILTER (WHERE pm.method = 'cash'),0)::float8 AS cash,
            COALESCE(SUM(pm.amount) FILTER (WHERE pm.method = 'pos'),0)::float8 AS pos,
            COALESCE(SUM(pm.amount) FILTER (WHERE pm.method = 'transfer'),0)::float8 AS transfer
     FROM payments pm WHERE ${PAY_LAGOS} BETWEEN $1 AND $2`,
    [from, to]
  );

  const dayRows = await query<{ date: string; method: string; amount: number }>(
    `SELECT to_char(${PAY_LAGOS},'YYYY-MM-DD') AS date, pm.method, SUM(pm.amount)::float8 AS amount
     FROM payments pm WHERE ${PAY_LAGOS} BETWEEN $1 AND $2 GROUP BY 1, 2`,
    [from, to]
  );
  const per_day: RevenueData["per_day"] = [];
  for (let d = from; d <= to; d = addDaysISO(d, 1)) {
    const rows = dayRows.filter((r) => r.date === d);
    const cash = rows.filter((r) => r.method === "cash").reduce((s, r) => s + r.amount, 0);
    const pos = rows.filter((r) => r.method === "pos").reduce((s, r) => s + r.amount, 0);
    const transfer = rows.filter((r) => r.method === "transfer").reduce((s, r) => s + r.amount, 0);
    per_day.push({ date: d, cash: Math.round(cash * 100) / 100, pos: Math.round(pos * 100) / 100, transfer: Math.round(transfer * 100) / 100, collected: Math.round((cash + pos + transfer) * 100) / 100 });
  }

  const [inv] = await query<{ invoices: number; invoiced: number; waived: number }>(
    `SELECT COUNT(*) FILTER (WHERE i.status <> 'void')::int AS invoices,
            COALESCE(SUM(it.sub - i.discount) FILTER (WHERE i.status <> 'void'), 0)::float8 AS invoiced,
            COUNT(*) FILTER (WHERE i.status = 'waived')::int AS waived
     FROM invoices i
     LEFT JOIN (SELECT invoice_id, SUM(qty * unit_price) AS sub FROM invoice_items GROUP BY invoice_id) it ON it.invoice_id = i.id
     WHERE ${INV_LAGOS} BETWEEN $1 AND $2`,
    [from, to]
  );
  const [disc] = await query<{ discounts: number }>(
    `SELECT COALESCE(SUM(i.discount) FILTER (WHERE i.status <> 'void'), 0)::float8 AS discounts FROM invoices i WHERE ${INV_LAGOS} BETWEEN $1 AND $2`,
    [from, to]
  );
  const [out] = await query<{ invoices: number; amount: number }>(
    `SELECT COUNT(*)::int AS invoices, COALESCE(SUM(balance), 0)::float8 AS amount
     FROM (SELECT GREATEST(GREATEST(COALESCE(it.sub,0) - i.discount, 0) - COALESCE(pay.paid,0), 0)::float8 AS balance
           FROM invoices i
           LEFT JOIN (SELECT invoice_id, SUM(qty * unit_price) AS sub FROM invoice_items GROUP BY invoice_id) it ON it.invoice_id = i.id
           LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM payments GROUP BY invoice_id) pay ON pay.invoice_id = i.id
           WHERE i.status IN ('open','partial')) s`
  );

  const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  return {
    from, to,
    totals: {
      payments: t.payments, collected: round(t.collected), cash: round(t.cash), pos: round(t.pos), transfer: round(t.transfer),
      invoices: inv.invoices, invoiced: round(inv.invoiced), discounts: round(disc.discounts), waived: inv.waived,
    },
    per_day,
    outstanding: { invoices: out.invoices, amount: round(out.amount) },
  };
}

/** Daily revenue spreadsheet: Date, Cash, POS, Transfer, Collected. */
export async function revenueCsv(from: string, to: string): Promise<string> {
  const r = await buildRevenue(from, to);
  return toCsv(
    ["Date", "Cash", "POS", "Transfer", "Collected"],
    r.per_day.map((d) => [d.date, d.cash, d.pos, d.transfer, d.collected])
  );
}
