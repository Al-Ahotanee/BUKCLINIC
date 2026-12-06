import bcrypt from "bcryptjs";
import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { STAFF_ROLES } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireRole("admin");
  if (error) return error;
  const users = await query(
    "SELECT id, role, name, email, matric_no, phone, specialization, active, created_at FROM users ORDER BY role, name"
  );
  return json({ users });
}

// Admin creates a staff account: { role, name, email, password, specialization }
export async function POST(req: Request) {
  const { user: admin, error } = await requireRole("admin");
  if (error) return error;

  const b = (await req.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
    specialization?: string;
    role?: string;
  };
  const role = (STAFF_ROLES as readonly string[]).includes(b.role ?? "doctor") ? (b.role ?? "doctor") : "";
  if (!role) return fail("Choose a valid staff role");
  const name = (b.name || "").trim();
  const email = (b.email || "").trim().toLowerCase();
  const password = b.password || "";
  const spec = (b.specialization || "").trim();
  if (name.length < 2) return fail("Enter the staff member's name");
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Enter a valid email");
  if (password.length < 8) return fail("Password must be at least 8 characters");

  const dup = await query("SELECT id FROM users WHERE email = $1", [email]);
  if (dup.length) return fail("Email already in use", 409);

  const hash = await bcrypt.hash(password, 10);
  const rows = await query<{ id: number }>(
    "INSERT INTO users (role, name, email, password_hash, specialization) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [role, name, email, hash, spec || null]
  );
  await audit(admin!, "create_user", "user", rows[0].id, `${role}: ${email}`);
  return json({ ok: true, id: rows[0].id }, 201);
}

// Activate / deactivate: { id, active }
export async function PATCH(req: Request) {
  const { user, error } = await requireRole("admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { id?: number; active?: boolean };
  const id = Number(b.id);
  if (!id) return fail("id required");
  if (id === user!.id) return fail("You cannot deactivate your own account");
  await query("UPDATE users SET active = $1 WHERE id = $2", [!!b.active, id]);
  return json({ ok: true });
}
