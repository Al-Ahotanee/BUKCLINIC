import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { loadChart } from "@/lib/chart";

export const dynamic = "force-dynamic";

// A patient's own record summary for the portal. Never contains history/examination text or private notes.
export async function GET() {
  const { user, error } = await requireRole("patient");
  if (error) return error;
  const [p] = await query<{ id: number }>("SELECT id FROM patients WHERE user_id = $1", [user!.id]);
  if (!p) return fail("No patient record found for this account", 404);
  const chart = await loadChart(p.id, "patient");
  if (!chart) return fail("No patient record found for this account", 404);
  return json(chart);
}
