import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getPatient } from "@/lib/patients";

export const dynamic = "force-dynamic";

// Max stored data URL length (base64). The client already resizes to <=320px (~30-60 KB); this is the safety net.
const MAX_DATA_URL = 400_000;
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// Records / admin: save the patient's photo (a small JPEG/PNG/WebP data URL).
// Patients may also set their OWN photo from their profile page.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "admin", "patient");
  if (error) return error;
  const id = Number((await params).id);
  if (user!.role === "patient") {
    const [own] = await query<{ user_id: number }>("SELECT user_id FROM patients WHERE id = $1", [id]);
    if (!own || own.user_id !== user!.id) return fail("Forbidden", 403);
  }
  const patient = await getPatient(id);
  if (!patient) return fail("Patient not found", 404);
  const b = (await req.json().catch(() => ({}))) as { photo?: string };
  const photo = typeof b.photo === "string" ? b.photo : "";
  if (!PHOTO_RE.test(photo)) return fail("Send the photo as a JPEG, PNG or WebP data URL");
  if (photo.length > MAX_DATA_URL) return fail("That photo is too large after resizing — try a smaller image");
  await query("UPDATE patients SET photo_url = $1, updated_at = NOW() WHERE id = $2", [photo, id]);
  await audit(user!, user!.role === "patient" ? "photo_upload_self" : "photo_upload", "patient", id, patient.patient_no);
  return json({ patient: await getPatient(id) });
}

// Records officer / admin: remove the photo.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "admin", "patient");
  if (error) return error;
  const id = Number((await params).id);
  if (user!.role === "patient") {
    const [own] = await query<{ user_id: number }>("SELECT user_id FROM patients WHERE id = $1", [id]);
    if (!own || own.user_id !== user!.id) return fail("Forbidden", 403);
  }
  const patient = await getPatient(id);
  if (!patient) return fail("Patient not found", 404);
  await query("UPDATE patients SET photo_url = NULL, updated_at = NOW() WHERE id = $1", [id]);
  await audit(user!, "photo_remove", "patient", id, patient.patient_no);
  return json({ patient: await getPatient(id) });
}
