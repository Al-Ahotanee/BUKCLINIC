import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { addLines, autoItems, INVOICE_SELECT, newInvoice, recalcStatus } from "@/lib/billing";
import { isoTs } from "@/lib/prescriptions";
import type { InvoiceSummary } from "@/lib/billing-types";

export const dynamic = "force-dynamic";

// List: ?status=open|partial|paid|waived|void|unpaid(open+partial)  &q=<invoice no / patient name / patient no>  &visit_id=N
// Paginated for huge ledgers: ?limit=<1..100> (default 50) &offset= (returns { invoices, total }), newest first.
export async function GET(req: Request) {
  const { error } = await requireRole("records", "admin");
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const where: string[] = [];
  const args: unknown[] = [];
  const status = sp.get("status") || "";
  if (status === "unpaid") where.push("i.status IN ('open','partial')");
  else if (["open", "partial", "paid", "waived", "void"].includes(status)) { args.push(status); where.push(`i.status = $${args.length}`); }
  const q = (sp.get("q") || "").trim().slice(0, 60);
  if (q) {
    args.push(`%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`);
    where.push(`(i.invoice_no ILIKE $${args.length} OR p.patient_no ILIKE $${args.length} OR (p.first_name || ' ' || p.last_name) ILIKE $${args.length})`);
  }
  const visitId = Number(sp.get("visit_id"));
  if (visitId) { args.push(visitId); where.push(`i.visit_id = $${args.length}`); }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 50, 1), 100);
  const offset = Math.max(Number(sp.get("offset")) || 0, 0);
  const [{ count }] = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM invoices i JOIN patients p ON p.id = i.patient_id ${whereSql}`,
    args
  );
  const rows = await query<InvoiceSummary>(
    `${INVOICE_SELECT} ${whereSql} ORDER BY i.id DESC LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
    [...args, limit, offset]
  );
  return json({ invoices: rows.map((r) => ({ ...r, created_at: isoTs(r.created_at) })), total: count });
}

// Create the invoice of a visit from what the visit generated: { visit_id }. One live invoice per visit (409 with its id if it exists).
export async function POST(req: Request) {
  const { user, error } = await requireRole("records", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { visit_id?: number };
  const visitId = Number(b.visit_id);
  if (!visitId) return fail("visit_id required");
  const [v] = await query<{ patient_id: number; status: string }>("SELECT patient_id, status FROM visits WHERE id = $1", [visitId]);
  if (!v) return fail("Visit not found", 404);
  if (v.status === "cancelled") return fail("This visit was cancelled", 409);
  const [exists] = await query<{ id: number }>("SELECT id FROM invoices WHERE visit_id = $1 AND status <> 'void'", [visitId]);
  if (exists) return json({ error: "This visit already has an invoice", id: exists.id }, 409);
  const id = await newInvoice(visitId, v.patient_id, user!.id);
  await addLines(id, await autoItems(visitId));
  await recalcStatus(id);
  await audit(user!, "create_invoice", "invoice", id, `visit ${visitId}`);
  return json({ ok: true, id }, 201);
}
