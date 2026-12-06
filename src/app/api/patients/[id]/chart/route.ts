import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { loadChart } from "@/lib/chart";

export const dynamic = "force-dynamic";

// Clinical staff: a patient's full chart (visits, vitals, diagnoses, prescriptions, labs, vaccines, documents).
// Records officers see demographics only, so they are not allowed here.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("doctor", "nurse", "admin");
  if (error) return error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return fail("Patient not found", 404);
  const chart = await loadChart(id, "staff");
  if (!chart) return fail("Patient not found", 404);
  await audit(user!, "view", "chart", id, chart.patient.patient_no);
  return json(chart);
}
