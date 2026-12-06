import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { loadInvoice, recalcStatus } from "@/lib/billing";
import { docNo } from "@/lib/documents";
import { text } from "@/lib/consultation";
import { PAY_METHODS, round2 } from "@/lib/billing-types";

export const dynamic = "force-dynamic";

// Take a payment: { amount, method: cash|pos|transfer, reference? }. Amount may not exceed the balance. Returns the updated invoice and the new receipt.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const inv = await loadInvoice(id);
  if (!inv) return fail("Invoice not found", 404);
  if (inv.status === "void" || inv.status === "waived") return fail(`This invoice is ${inv.status}`, 409);
  if (inv.status === "paid" || inv.balance <= 0) return fail("This invoice is already fully paid", 409);
  const b = (await req.json().catch(() => ({}))) as { amount?: number; method?: string; reference?: string };
  const amount = round2(Number(b.amount));
  if (!Number.isFinite(amount) || amount <= 0) return fail("Enter the amount received");
  if (amount > inv.balance + 0.001) return fail(`Amount is more than the balance (${inv.balance.toFixed(2)})`, 409);
  const method = (PAY_METHODS as readonly string[]).includes(b.method ?? "") ? (b.method as string) : "";
  if (!method) return fail("Choose cash, POS or transfer");
  const reference = text(b.reference, 80);
  if (method !== "cash" && reference.length < 3) return fail("Enter the POS / transfer reference");
  const [row] = await query<{ id: number }>("INSERT INTO payments (invoice_id, amount, method, reference, received_by) VALUES ($1,$2,$3,$4,$5) RETURNING id", [id, amount, method, reference || null, user!.id]);
  await query("UPDATE payments SET receipt_no = $1 WHERE id = $2", [docNo("RCT", row.id), row.id]);
  await recalcStatus(id);
  await audit(user!, "payment_received", "invoice", id, `${amount.toFixed(2)} ${method}`);
  return json({ ok: true, payment_id: row.id, invoice: await loadInvoice(id) }, 201);
}
