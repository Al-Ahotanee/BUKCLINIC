import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { text } from "@/lib/consultation";
import { SERVICE_CATEGORIES, round2, type Service } from "@/lib/billing-types";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireRole("records", "admin");
  if (error) return error;
  const services = await query<Service>("SELECT id, name, category, price::float8 AS price, active FROM services ORDER BY category, name");
  return json({ services });
}

// Admin adds a service: { name, category, price }
export async function POST(req: Request) {
  const { user, error } = await requireRole("admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { name?: string; category?: string; price?: number };
  const name = text(b.name, 120);
  const price = round2(Number(b.price));
  if (name.length < 3) return fail("Enter the service name");
  if (!Number.isFinite(price) || price < 0) return fail("Enter a valid price");
  const category = (SERVICE_CATEGORIES as readonly string[]).includes(b.category ?? "") ? (b.category as string) : "other";
  const dup = await query("SELECT id FROM services WHERE lower(name) = lower($1)", [name]);
  if (dup.length) return fail("This service already exists", 409);
  const [row] = await query<{ id: number }>("INSERT INTO services (name, category, price) VALUES ($1,$2,$3) RETURNING id", [name, category, price]);
  await audit(user!, "add_service", "service", row.id, `${name} ${price}`);
  return json({ ok: true, id: row.id }, 201);
}
