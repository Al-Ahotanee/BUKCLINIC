import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { advanceVisit, text } from "@/lib/consultation";

export const dynamic = "force-dynamic";

// PATCH { action: "dispense", note? } — marks the whole prescription as dispensed.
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
  const b = (await req.json().catch(() => ({}))) as { action?: string; note?: string };
  if (b.action !== "dispense") return fail("Unknown action");
  await query("UPDATE prescriptions SET dispensed_at = NOW(), dispensed_by = $1, dispense_note = $2 WHERE id = $3", [user!.id, text(b.note, 500) || null, id]);
  await audit(user!, "dispensed", "prescription", id);
  await advanceVisit(rx.visit_id);
  return json({ ok: true });
}
