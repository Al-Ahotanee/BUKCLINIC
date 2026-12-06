import { requireRole, json, fail } from "@/lib/auth";
import { loadVisitPrescription } from "@/lib/documents";

export const dynamic = "force-dynamic";

// Printable prescription for a clinic visit. Doctor/pharmacist/admin (drafts included for staff);
// a patient only sees their own once the doctor has sent it.
export async function GET(_req: Request, { params }: { params: Promise<{ visitId: string }> }) {
  const { user, error } = await requireRole("patient", "doctor", "pharmacist", "admin");
  if (error) return error;
  const id = Number((await params).visitId);
  if (!Number.isInteger(id)) return fail("Prescription not found", 404);
  const found = await loadVisitPrescription(id);
  if (!found) return fail("Prescription not found", 404);
  if (user!.role === "patient" && (found.patient_user_id !== user!.id || found.doc.draft)) return fail("Prescription not found", 404);
  if (user!.role === "pharmacist" && found.doc.draft) return fail("Prescription not found", 404);
  return json({ prescription: found.doc });
}
