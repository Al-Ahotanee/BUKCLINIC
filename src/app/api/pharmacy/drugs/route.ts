import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { text } from "@/lib/consultation";
import type { Drug } from "@/lib/pharmacy-types";

export const dynamic = "force-dynamic";

export const DRUG_SQL = `SELECT d.id, d.name, d.form, d.reorder_level, d.active, d.unit_price::float8 AS unit_price, COALESCE(SUM(m.qty),0)::int AS stock
  FROM drugs d LEFT JOIN stock_movements m ON m.drug_id = d.id`;

// Formulary with stock. Doctors get names + availability only (for the prescription picker); pharmacy/admin get quantities.
// ?q= filters by name, ?all=1 includes inactive drugs (pharmacy/admin).
export async function GET(req: Request) {
  const { user, error } = await requireRole("doctor", "pharmacist", "admin");
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") || "").trim().slice(0, 60);
  const manager = user!.role !== "doctor";
  const where: string[] = [];
  const args: unknown[] = [];
  if (!(manager && sp.get("all") === "1")) where.push("d.active = TRUE");
  if (q) {
    args.push(`%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`);
    where.push(`d.name ILIKE $${args.length}`);
  }
  const rows = await query<Omit<Drug, "in_stock">>(`${DRUG_SQL} ${where.length ? "WHERE " + where.join(" AND ") : ""} GROUP BY d.id ORDER BY d.name`, args);
  const drugs: Drug[] = rows.map((r) => ({ ...r, stock: manager ? r.stock : 0, reorder_level: manager ? r.reorder_level : 0, unit_price: manager ? r.unit_price : 0, in_stock: r.stock > 0 }));
  return json({ drugs });
}

// Add a drug to the formulary: { name, form?, reorder_level? }
export async function POST(req: Request) {
  const { user, error } = await requireRole("pharmacist", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { name?: string; form?: string; reorder_level?: number };
  const name = text(b.name, 120);
  if (name.length < 3) return fail("Enter the drug name with strength, e.g. Paracetamol 500 mg tablet");
  const reorder = Number.isInteger(Number(b.reorder_level)) && Number(b.reorder_level) >= 0 ? Number(b.reorder_level) : 20;
  const dup = await query("SELECT id FROM drugs WHERE lower(name) = lower($1)", [name]);
  if (dup.length) return fail("This drug is already in the formulary", 409);
  const [row] = await query<{ id: number }>("INSERT INTO drugs (name, form, reorder_level) VALUES ($1,$2,$3) RETURNING id", [name, text(b.form, 30) || null, reorder]);
  await audit(user!, "add_drug", "drug", row.id, name);
  return json({ ok: true, id: row.id }, 201);
}
