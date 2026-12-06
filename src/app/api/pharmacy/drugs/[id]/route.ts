import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// PATCH { reorder_level?, active? } — change the re-order level or retire/restore a drug.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("pharmacist", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const b = (await req.json().catch(() => ({}))) as { reorder_level?: number; active?: boolean; unit_price?: number };
  const [d] = await query<{ name: string }>("SELECT name FROM drugs WHERE id = $1", [id]);
  if (!d) return fail("Drug not found", 404);
  if (b.reorder_level !== undefined) {
    const n = Number(b.reorder_level);
    if (!Number.isInteger(n) || n < 0 || n > 100000) return fail("Re-order level must be a whole number");
    await query("UPDATE drugs SET reorder_level = $1 WHERE id = $2", [n, id]);
  }
  if (b.unit_price !== undefined) {
    const p = Math.round(Number(b.unit_price) * 100) / 100;
    if (!Number.isFinite(p) || p < 0 || p > 10_000_000) return fail("Enter a valid price");
    await query("UPDATE drugs SET unit_price = $1 WHERE id = $2", [p, id]);
  }
  if (typeof b.active === "boolean") await query("UPDATE drugs SET active = $1 WHERE id = $2", [b.active, id]);
  await audit(user!, "update_drug", "drug", id, d.name);
  return json({ ok: true });
}
