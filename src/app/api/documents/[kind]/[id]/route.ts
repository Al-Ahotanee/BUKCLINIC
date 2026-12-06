import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { loadCertificate, loadReferral } from "@/lib/documents";

export const dynamic = "force-dynamic";

// A printable certificate or referral letter. Clinical staff may open any; a patient only their own.
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { user, error } = await requireRole("patient", "doctor", "nurse", "records", "admin");
  if (error) return error;
  const { kind, id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) return fail("Document not found", 404);

  if (kind === "certificate") {
    const found = await loadCertificate(n);
    if (!found || (user!.role === "patient" && found.patient_user_id !== user!.id)) return fail("Document not found", 404);
    await audit(user!, "view", "certificate", n);
    return json({ kind, document: found.doc });
  }
  if (kind === "referral") {
    const found = await loadReferral(n);
    if (!found || (user!.role === "patient" && found.patient_user_id !== user!.id)) return fail("Document not found", 404);
    await audit(user!, "view", "referral", n);
    return json({ kind, document: found.doc });
  }
  return fail("Document not found", 404);
}
