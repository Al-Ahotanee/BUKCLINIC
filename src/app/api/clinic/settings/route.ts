import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { SETTING_KEYS, SETTING_MAX, type ClinicSettings } from "@/lib/clinic-settings";

export const dynamic = "force-dynamic";

// Public read: the clinic's own contact details (used by letterheads and the queue board — not sensitive).
export async function GET() {
  const rows = await query<{ key: string; value: string }>("SELECT key, value FROM clinic_settings");
  const settings: Record<string, string> = {};
  for (const r of rows) if (SETTING_KEYS.includes(r.key as keyof ClinicSettings)) settings[r.key] = r.value;
  return json({ settings });
}

// Admin: update the settings used on letterheads and printable documents. Body: { key: value, ... }
export async function PUT(req: Request) {
  const { user, error } = await requireRole("admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const entries = SETTING_KEYS.filter((k) => typeof b[k] === "string").map((k) => {
    const v = String(b[k]).trim().slice(0, SETTING_MAX[k] ?? 200);
    return { key: k, value: v };
  });
  if (!entries.length) return fail("Nothing to update");
  for (const e of entries) {
    await query("INSERT INTO clinic_settings (key, value, updated_at) VALUES ($1, $2, NOW()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()", [e.key, e.value]);
  }
  await audit(user!, "update", "clinic_settings", undefined, entries.map((e) => e.key).join(","));
  const rows = await query<{ key: string; value: string }>("SELECT key, value FROM clinic_settings");
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  return json({ settings });
}
