import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { advanceVisit, text } from "@/lib/consultation";

export const dynamic = "force-dynamic";

// PATCH { action: "dispense", note?, lines?: [{drug_id, qty}] } — marks the whole prescription as dispensed.
// When lines are given, stock is checked first (409 if short) and one "dispense" movement per line is written.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("pharmacist", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const [rx] = await query<{ visit_id: number | null; sent_at: string | null; dispensed_at: string | null }>(
    "SELECT visit_id, sent_at::text AS sent_at, dispensed_at::text AS dispensed_at FROM prescriptions WHERE id = $1",
    [id]
  );
  if (!rx || !rx.visit_id) return fail("Prescription not found", 404);
  if (!rx.sent_at) return fail("The doctor has not sent this prescription yet", 409);
  if (rx.dispensed_at) return fail("Already dispensed", 409);
  const b = (await req.json().catch(() => ({}))) as { action?: string; note?: string; lines?: Array<{ drug_id?: number; qty?: number }> };
  if (b.action !== "dispense") return fail("Unknown action");

  // Validate and total the stock lines per drug before changing anything.
  const need = new Map<number, number>();
  for (const l of Array.isArray(b.lines) ? b.lines.slice(0, 40) : []) {
    const did = Number(l.drug_id);
    const qty = Number(l.qty);
    if (!did && !qty) continue;
    if (!Number.isInteger(did) || did <= 0 || !Number.isInteger(qty) || qty <= 0 || qty > 100000) return fail("Each stock line needs a drug and a whole number quantity");
    need.set(did, (need.get(did) ?? 0) + qty);
  }
  for (const [did, qty] of need) {
    const [d] = await query<{ name: string; stock: number }>(
      "SELECT d.name, COALESCE((SELECT SUM(qty) FROM stock_movements WHERE drug_id = d.id),0)::int AS stock FROM drugs d WHERE d.id = $1",
      [did]
    );
    if (!d) return fail("Drug not found in the formulary", 404);
    if (d.stock < qty) return fail(`Not enough stock for ${d.name} (on hand ${d.stock}, needed ${qty}). Receive stock or leave that line out.`, 409);
  }
  const [rxNo] = await query<{ rx_no: string }>("SELECT rx_no FROM prescriptions WHERE id = $1", [id]);
  for (const [did, qty] of need) {
    await query("INSERT INTO stock_movements (drug_id, kind, qty, note, prescription_id, user_id) VALUES ($1,'dispense',$2,$3,$4,$5)", [did, -qty, rxNo?.rx_no ?? null, id, user!.id]);
  }
  await query("UPDATE prescriptions SET dispensed_at = NOW(), dispensed_by = $1, dispense_note = $2 WHERE id = $3", [user!.id, text(b.note, 500) || null, id]);
  await audit(user!, "dispensed", "prescription", id, need.size ? `${need.size} stock line(s) deducted` : "no stock lines");
  await advanceVisit(rx.visit_id);
  return json({ ok: true });
}
