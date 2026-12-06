import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { round2 } from "@/lib/billing-types";

export const dynamic = "force-dynamic";

// Admin: { price?, active? }. Changing a price never changes invoices that already exist (items keep the price they were created with).
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("admin");
  if (error) return error;
  const id = Number((await params).id);
  const b = (await req.json().catch(() => ({}))) as { price?: number; active?: boolean };
  const [s] = await query<{ name: string }>("SELECT name FROM services WHERE id = $1", [id]);
  if (!s) return fail("Service not found", 404);
  if (b.price !== undefined) {
    const p = round2(Number(b.price));
    if (!Number.isFinite(p) || p < 0 || p > 10_000_000) return fail("Enter a valid price");
    await query("UPDATE services SET price = $1 WHERE id = $2", [p, id]);
  }
  if (typeof b.active === "boolean") await query("UPDATE services SET active = $1 WHERE id = $2", [b.active, id]);
  await audit(user!, "update_service", "service", id, `${s.name}${b.price !== undefined ? " price " + b.price : ""}`);
  return json({ ok: true });
}
