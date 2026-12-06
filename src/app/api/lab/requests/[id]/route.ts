import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { advanceVisit, text } from "@/lib/consultation";
import { LAB_FLAGS } from "@/lib/ancillary-types";

export const dynamic = "force-dynamic";

// PATCH { action: "collect" } or { action: "result", result_value, unit, reference_range, flag, result_text }
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("lab", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const [row] = await query<{ status: string; visit_id: number }>("SELECT status, visit_id FROM lab_requests WHERE id = $1", [id]);
  if (!row) return fail("Request not found", 404);
  if (row.status === "cancelled") return fail("The doctor cancelled this request", 409);
  if (row.status === "completed") return fail("Result already entered", 409);

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (b.action === "collect") {
    await query("UPDATE lab_requests SET status = 'collected' WHERE id = $1 AND status = 'requested'", [id]);
    await audit(user!, "lab_collected", "lab_request", id);
    return json({ ok: true });
  }
  if (b.action === "result") {
    // Process-integrity guard (UAT finding F-01): a result may only be entered
    // after the sample has been collected, so the worklist reflects reality.
    if (row.status !== "collected") return fail("Collect the sample before entering a result", 409);
    const value = text(b.result_value, 200);
    const comment = text(b.result_text, 1000);
    if (!value && !comment) return fail("Enter a result value or a comment");
    const flag = LAB_FLAGS.includes(b.flag as (typeof LAB_FLAGS)[number]) ? (b.flag as string) : null;
    await query(
      `UPDATE lab_requests SET status = 'completed', result_value = $1, unit = $2, reference_range = $3, flag = $4, result_text = $5,
         resulted_by = $6, resulted_at = NOW() WHERE id = $7`,
      [value || null, text(b.unit, 40) || null, text(b.reference_range, 80) || null, flag, comment || null, user!.id, id]
    );
    await audit(user!, "lab_resulted", "lab_request", id, flag ?? undefined);
    await advanceVisit(row.visit_id);
    return json({ ok: true });
  }
  return fail("Unknown action");
}
