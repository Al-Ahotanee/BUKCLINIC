import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getVisit } from "@/lib/visits";
import { text } from "@/lib/consultation";
import { LAB_TEST_CATEGORY } from "@/lib/consultation-types";

export const dynamic = "force-dynamic";

// Doctor: request laboratory tests. { tests: [{ test_name, priority?, clinical_note? }] }
export async function POST(req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { user, error } = await requireRole("doctor");
  if (error) return error;
  const visitId = Number((await params).visitId);
  const visit = await getVisit(visitId);
  if (!visit) return fail("Visit not found", 404);
  if (visit.status === "completed" || visit.status === "cancelled") return fail(`This visit is already ${visit.status}`, 409);
  if (visit.doctor_id && visit.doctor_id !== user!.id) return fail("This visit is assigned to another doctor", 409);

  const b = (await req.json().catch(() => ({}))) as { tests?: Array<Record<string, unknown>> };
  const tests = (Array.isArray(b.tests) ? b.tests : []).slice(0, 15).map((t) => ({
    name: text(t.test_name, 120),
    priority: t.priority === "urgent" ? "urgent" : "routine",
    note: text(t.clinical_note, 300) || null,
  })).filter((t) => t.name);
  if (!tests.length) return fail("Choose at least one test");

  const dup = await query<{ test_name: string }>("SELECT test_name FROM lab_requests WHERE visit_id = $1 AND status IN ('requested','collected')", [visitId]);
  const have = new Set(dup.map((d) => d.test_name.toLowerCase()));
  let added = 0;
  for (const t of tests) {
    if (have.has(t.name.toLowerCase())) continue;
    await query(
      "INSERT INTO lab_requests (visit_id, patient_id, test_name, category, priority, clinical_note, requested_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [visitId, visit.patient_id, t.name, LAB_TEST_CATEGORY(t.name), t.priority, t.note, user!.id]
    );
    added++;
  }
  await audit(user!, "lab_requested", "visit", visitId, `${added} test(s)`);
  return json({ ok: true, added });
}

// Doctor: cancel a request that has not been collected yet. ?id=
export async function DELETE(req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { user, error } = await requireRole("doctor");
  if (error) return error;
  const visitId = Number((await params).visitId);
  const id = Number(new URL(req.url).searchParams.get("id"));
  const rows = await query<{ status: string }>("SELECT status FROM lab_requests WHERE id = $1 AND visit_id = $2", [id, visitId]);
  if (!rows.length) return fail("Request not found", 404);
  if (rows[0].status !== "requested") return fail("The laboratory has already started this test", 409);
  await query("UPDATE lab_requests SET status = 'cancelled' WHERE id = $1", [id]);
  await audit(user!, "lab_cancelled", "lab_request", id);
  return json({ ok: true });
}
