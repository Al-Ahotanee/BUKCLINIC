import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { addLines, autoItems, loadInvoice, recalcStatus } from "@/lib/billing";
import { text } from "@/lib/consultation";
import { round2 } from "@/lib/billing-types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "admin", "patient");
  if (error) return error;
  const inv = await loadInvoice(Number((await params).id));
  if (!inv) return fail("Invoice not found", 404);
  // Patients may only read their own invoice (404 for anyone else's so existence is not leaked).
  if (user!.role === "patient") {
    const mine = await query<{ id: number }>("SELECT id FROM patients WHERE user_id = $1", [user!.id]);
    if (!mine[0] || mine[0].id !== inv.patient_id) return fail("Invoice not found", 404);
  }
  await audit(user!, "view", "invoice", inv.id);
  return json({ invoice: inv });
}

// PATCH actions (records + admin): add_item {description, qty, unit_price} | remove_item {item_id} | refresh (rebuild automatic charges, only before any payment)
// admin only: set_discount {discount} | waive {note} | void {note} | reopen
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const inv = await loadInvoice(id);
  if (!inv) return fail("Invoice not found", 404);
  const b = (await req.json().catch(() => ({}))) as { action?: string; description?: string; qty?: number; unit_price?: number; item_id?: number; discount?: number; note?: string };
  const adminOnly = ["set_discount", "waive", "void", "reopen"];
  if (adminOnly.includes(b.action ?? "") && user!.role !== "admin") return fail("Only the administrator can do this", 403);
  const closed = inv.status === "void" || inv.status === "waived";
  if (closed && b.action !== "reopen") return fail(`This invoice is ${inv.status}`, 409);

  switch (b.action) {
    case "add_item": {
      const description = text(b.description, 120);
      const qty = Number(b.qty ?? 1);
      const price = Number(b.unit_price);
      if (description.length < 2) return fail("Describe the charge");
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return fail("Quantity must be a whole number");
      if (!Number.isFinite(price) || price < 0 || price > 10_000_000) return fail("Enter a valid price");
      await addLines(id, [{ description, qty, unit_price: price, source: "manual" }]);
      break;
    }
    case "remove_item": {
      if (inv.paid > 0) return fail("Items cannot be removed after a payment was taken", 409);
      await query("DELETE FROM invoice_items WHERE id = $1 AND invoice_id = $2", [Number(b.item_id), id]);
      break;
    }
    case "refresh": {
      if (inv.paid > 0) return fail("Cannot refresh after a payment was taken", 409);
      if (!inv.visit_id) return fail("This invoice is not linked to a visit");
      await query("DELETE FROM invoice_items WHERE invoice_id = $1 AND source <> 'manual'", [id]);
      await addLines(id, await autoItems(inv.visit_id));
      break;
    }
    case "set_discount": {
      const d = round2(Number(b.discount));
      if (!Number.isFinite(d) || d < 0 || d > inv.subtotal) return fail("Discount must be between 0 and the subtotal");
      await query("UPDATE invoices SET discount = $1 WHERE id = $2", [d, id]);
      break;
    }
    case "waive":
    case "void": {
      const note = text(b.note, 300);
      if (note.length < 3) return fail("Give a reason");
      if (b.action === "void" && inv.paid > 0) return fail("An invoice with payments cannot be voided", 409);
      await query("UPDATE invoices SET status = $1, note = $2 WHERE id = $3", [b.action === "waive" ? "waived" : "void", note, id]);
      break;
    }
    case "reopen": {
      if (!closed) return fail("Invoice is not closed");
      const [dup] = inv.visit_id ? await query("SELECT id FROM invoices WHERE visit_id = $1 AND status <> 'void' AND id <> $2", [inv.visit_id, id]) : [];
      if (dup) return fail("Another live invoice exists for this visit", 409);
      await query("UPDATE invoices SET status = 'open' WHERE id = $1", [id]);
      break;
    }
    default:
      return fail("Unknown action");
  }
  await recalcStatus(id);
  await audit(user!, `invoice_${b.action}`, "invoice", id, b.note ? text(b.note, 100) : undefined);
  return json({ ok: true, invoice: await loadInvoice(id) });
}
