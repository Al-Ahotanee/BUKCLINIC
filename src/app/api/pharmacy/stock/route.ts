import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { text } from "@/lib/consultation";
import { isoTs } from "@/lib/prescriptions";
import type { StockAlerts, StockMovement } from "@/lib/pharmacy-types";

export const dynamic = "force-dynamic";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// GET -> alerts (low stock, batches expiring within 90 days while the drug is still in stock).
// GET ?drug_id=N -> that drug's last 30 stock movements.
export async function GET(req: Request) {
  const { error } = await requireRole("pharmacist", "admin");
  if (error) return error;
  const drugId = Number(new URL(req.url).searchParams.get("drug_id"));
  if (drugId) {
    const rows = await query<StockMovement>(
      `SELECT m.id::int AS id, m.kind, m.qty, m.batch_no, to_char(m.expiry_date,'YYYY-MM-DD') AS expiry_date, m.note, u.name AS user_name, m.created_at::text AS created_at
       FROM stock_movements m LEFT JOIN users u ON u.id = m.user_id WHERE m.drug_id = $1 ORDER BY m.id DESC LIMIT 30`,
      [drugId]
    );
    return json({ movements: rows.map((r) => ({ ...r, created_at: isoTs(r.created_at) })) });
  }
  const low = await query<StockAlerts["low"][number]>(
    `SELECT d.id, d.name, d.reorder_level, COALESCE(SUM(m.qty),0)::int AS stock FROM drugs d LEFT JOIN stock_movements m ON m.drug_id = d.id
     WHERE d.active = TRUE GROUP BY d.id HAVING COALESCE(SUM(m.qty),0) <= d.reorder_level ORDER BY COALESCE(SUM(m.qty),0), d.name LIMIT 100`
  );
  const expiring = await query<StockAlerts["expiring"][number]>(
    `SELECT d.id AS drug_id, d.name, m.batch_no, to_char(m.expiry_date,'YYYY-MM-DD') AS expiry_date, (m.expiry_date - CURRENT_DATE)::int AS days_left
     FROM stock_movements m JOIN drugs d ON d.id = m.drug_id
     WHERE m.kind = 'receive' AND m.expiry_date IS NOT NULL AND m.expiry_date <= CURRENT_DATE + 90
       AND (SELECT COALESCE(SUM(qty),0) FROM stock_movements x WHERE x.drug_id = d.id) > 0
     ORDER BY m.expiry_date LIMIT 50`
  );
  return json({ low, expiring } satisfies StockAlerts);
}

// POST { drug_id, kind: "receive"|"adjust", qty, batch_no?, expiry_date?, note? }
// receive: qty > 0 (delivery). adjust: signed qty, note required (stock-take, damage, expiry write-off); never below zero.
export async function POST(req: Request) {
  const { user, error } = await requireRole("pharmacist", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { drug_id?: number; kind?: string; qty?: number; batch_no?: string; expiry_date?: string; note?: string };
  const drugId = Number(b.drug_id);
  const qty = Number(b.qty);
  const kind = b.kind;
  if (kind !== "receive" && kind !== "adjust") return fail("kind must be receive or adjust");
  if (!Number.isInteger(qty) || qty === 0 || Math.abs(qty) > 1_000_000) return fail("Enter a whole number quantity");
  if (kind === "receive" && qty < 0) return fail("A delivery must be a positive quantity");
  const note = text(b.note, 300);
  if (kind === "adjust" && note.length < 3) return fail("Give a reason for the adjustment");
  const expiry = (b.expiry_date || "").trim();
  if (expiry && !DAY.test(expiry)) return fail("Expiry date must be YYYY-MM-DD");
  const [d] = await query<{ name: string; stock: number }>(
    "SELECT d.name, COALESCE((SELECT SUM(qty) FROM stock_movements WHERE drug_id = d.id),0)::int AS stock FROM drugs d WHERE d.id = $1",
    [drugId]
  );
  if (!d) return fail("Drug not found", 404);
  if (d.stock + qty < 0) return fail(`Stock cannot go below zero (on hand: ${d.stock})`, 409);
  await query(
    "INSERT INTO stock_movements (drug_id, kind, qty, batch_no, expiry_date, note, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [drugId, kind, qty, text(b.batch_no, 60) || null, expiry || null, note || null, user!.id]
  );
  await audit(user!, kind === "receive" ? "stock_received" : "stock_adjusted", "drug", drugId, `${d.name}: ${qty > 0 ? "+" : ""}${qty}`);
  return json({ ok: true, stock: d.stock + qty }, 201);
}
