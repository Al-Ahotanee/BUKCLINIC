import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import { createSession, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (b.email || "").trim().toLowerCase();
  const password = b.password || "";
  if (!email || !password) return fail("Email and password are required");

  const rows = await query<{
    id: number;
    role: string;
    name: string;
    password_hash: string;
    active: boolean;
    failed_logins: number;
    locked_until: string | null;
  }>("SELECT id, role, name, password_hash, active, failed_logins, locked_until FROM users WHERE email = $1", [email]);
  const u = rows[0];

  if (u && u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
    await audit(u, "login_blocked", "user", u.id, "account temporarily locked");
    return fail(`Too many failed attempts. Try again in ${LOCK_MINUTES} minutes or ask the administrator.`, 429);
  }

  if (!u || !(await bcrypt.compare(password, u.password_hash))) {
    if (u) {
      const fails = u.failed_logins + 1;
      const lock = fails >= MAX_FAILS;
      await query(
        `UPDATE users SET failed_logins = $1, locked_until = ${lock ? `NOW() + INTERVAL '${LOCK_MINUTES} minutes'` : "NULL"} WHERE id = $2`,
        [lock ? 0 : fails, u.id]
      );
      await audit(u, "login_failed", "user", u.id, lock ? `locked for ${LOCK_MINUTES} min` : `attempt ${fails}`);
    } else {
      await audit({ id: 0, name: "unknown", role: "-" }, "login_failed", "user", null, `unknown email ${email.slice(0, 80)}`);
    }
    return fail("Invalid email or password", 401);
  }
  if (!u.active) {
    await audit(u, "login_blocked", "user", u.id, "deactivated account");
    return fail("This account has been deactivated", 403);
  }

  // Remember the PREVIOUS login for the notifications feed ("since your last login").
  const [prev] = await query<{ last_login_at: string | null }>("SELECT last_login_at::text AS last_login_at FROM users WHERE id = $1", [u.id]);
  await query("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1", [u.id]);
  const since = prev?.last_login_at ? prev.last_login_at.replace(" ", "T").replace(/\+00$/, "+00:00") : new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const store = await cookies();
  store.set("notif_since", since, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
  await audit(u, "login", "user", u.id);
  await createSession(u);
  return json({ ok: true, role: u.role });
}
