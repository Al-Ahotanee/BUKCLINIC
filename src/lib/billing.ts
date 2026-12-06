import { query } from "./db";
import { docNo } from "./documents";
import { isoTs } from "./prescriptions";
import { round2, type InvoiceDetail, type InvoiceItem, type InvoiceStatus, type InvoiceSummary, type Payment } from "./billing-types";

export const INVOICE_SELECT = `
  SELECT i.id, i.invoice_no, i.visit_id, i.patient_id, p.patient_no, trim(p.first_name || ' ' || p.last_name) AS patient_name, i.status,
         GREATEST(COALESCE(it.sub,0) - i.discount, 0)::float8 AS total, COALESCE(pay.paid,0)::float8 AS paid,
         GREATEST(GREATEST(COALESCE(it.sub,0) - i.discount, 0) - COALESCE(pay.paid,0), 0)::float8 AS balance, i.created_at::text AS created_at
  FROM invoices i JOIN patients p ON p.id = i.patient_id
  LEFT JOIN (SELECT invoice_id, SUM(qty * unit_price) AS sub FROM invoice_items GROUP BY invoice_id) it ON it.invoice_id = i.id
  LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM payments GROUP BY invoice_id) pay ON pay.invoice_id = i.id`;

type Line = { description: string; qty: number; unit_price: number; source: InvoiceItem["source"] };

/** Charges a visit has generated so far: consultation, lab tests, medical certificate, dispensed drugs that have a unit price. */
export async function autoItems(visitId: number): Promise<Line[]> {
  const out: Line[] = [];
  const priceOf = async (name: string) => Number((await query<{ price: number }>("SELECT price::float8 AS price FROM services WHERE name = $1 AND active = TRUE", [name]))[0]?.price ?? 0);
  const [v] = await query<{ type: string }>("SELECT type FROM visits WHERE id = $1", [visitId]);
  if (!v) return out;
  const cons = v.type === "follow_up" ? "Follow-up consultation" : v.type === "emergency" ? "Emergency consultation" : "Consultation";
  out.push({ description: cons, qty: 1, unit_price: await priceOf(cons), source: "consultation" });
  const labs = await query<{ test_name: string }>("SELECT test_name FROM lab_requests WHERE visit_id = $1 AND status <> 'cancelled' ORDER BY id", [visitId]);
  for (const l of labs) out.push({ description: l.test_name, qty: 1, unit_price: await priceOf(l.test_name), source: "lab" });
  const certs = await query("SELECT id FROM medical_certificates WHERE visit_id = $1", [visitId]);
  if (certs.length) out.push({ description: "Medical certificate", qty: certs.length, unit_price: await priceOf("Medical certificate"), source: "document" });
  const drugs = await query<{ name: string; qty: number; unit_price: number }>(
    `SELECT d.name, SUM(-m.qty)::int AS qty, d.unit_price::float8 AS unit_price FROM stock_movements m JOIN drugs d ON d.id = m.drug_id
     WHERE m.kind = 'dispense' AND m.prescription_id IN (SELECT id FROM prescriptions WHERE visit_id = $1) GROUP BY d.id HAVING d.unit_price > 0 ORDER BY d.name`,
    [visitId]
  );
  for (const d of drugs) if (d.qty > 0) out.push({ description: d.name, qty: d.qty, unit_price: d.unit_price, source: "drug" });
  return out;
}

export async function addLines(invoiceId: number, lines: Line[]) {
  for (const l of lines) {
    await query("INSERT INTO invoice_items (invoice_id, description, qty, unit_price, source) VALUES ($1,$2,$3,$4,$5)", [invoiceId, l.description, l.qty, round2(l.unit_price), l.source]);
  }
}

/** Re-derives open / partial / paid from the items, discount and payments. Waived and void are final until an admin changes them. */
export async function recalcStatus(invoiceId: number): Promise<InvoiceStatus> {
  const [r] = await query<InvoiceSummary>(`${INVOICE_SELECT} WHERE i.id = $1`, [invoiceId]);
  if (!r) return "open";
  if (r.status === "waived" || r.status === "void") return r.status;
  const status: InvoiceStatus = r.balance <= 0 ? "paid" : r.paid > 0 ? "partial" : "open";
  if (status !== r.status) await query("UPDATE invoices SET status = $1 WHERE id = $2", [status, invoiceId]);
  return status;
}

export async function newInvoice(visitId: number | null, patientId: number, userId: number): Promise<number> {
  const [row] = await query<{ id: number }>("INSERT INTO invoices (visit_id, patient_id, created_by) VALUES ($1,$2,$3) RETURNING id", [visitId, patientId, userId]);
  await query("UPDATE invoices SET invoice_no = $1 WHERE id = $2", [docNo("INV", row.id), row.id]);
  return row.id;
}

export async function loadInvoice(id: number): Promise<InvoiceDetail | null> {
  const [r] = await query<InvoiceSummary & { discount: number; note: string | null; phone: string | null; created_by_name: string | null }>(
    `SELECT s.*, i2.discount::float8 AS discount, i2.note, p.phone, u.name AS created_by_name
     FROM (${INVOICE_SELECT} WHERE i.id = $1) s JOIN invoices i2 ON i2.id = s.id JOIN patients p ON p.id = s.patient_id LEFT JOIN users u ON u.id = i2.created_by`,
    [id]
  );
  if (!r) return null;
  const items = await query<Omit<InvoiceItem, "amount">>("SELECT id, description, qty, unit_price::float8 AS unit_price, source FROM invoice_items WHERE invoice_id = $1 ORDER BY id", [id]);
  const payments = await query<Payment>(
    `SELECT pm.id, pm.receipt_no, pm.amount::float8 AS amount, pm.method, pm.reference, u.name AS received_by_name, pm.created_at::text AS created_at
     FROM payments pm LEFT JOIN users u ON u.id = pm.received_by WHERE pm.invoice_id = $1 ORDER BY pm.id`,
    [id]
  );
  const full = items.map((i) => ({ ...i, amount: round2(i.qty * i.unit_price) }));
  return {
    ...r,
    created_at: isoTs(r.created_at),
    subtotal: round2(full.reduce((s, i) => s + i.amount, 0)),
    items: full,
    payments: payments.map((p) => ({ ...p, created_at: isoTs(p.created_at) })),
  };
}
