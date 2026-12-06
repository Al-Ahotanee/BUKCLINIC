import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { ALL_FIELDS, CLINICAL_ONLY, cleanPatientInput, getPatient } from "@/lib/patients";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  return Number.isInteger(id) ? getPatient(id) : undefined;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const patient = await load(params);
  if (!patient) return fail("Patient not found", 404);
  await audit(user!, "view", "patient", patient.id, patient.patient_no);
  return json({ patient });
}

// Records officer / admin: any field. Nurse / doctor: clinical fields only (blood group, genotype, allergies, chronic conditions).
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const patient = await load(params);
  if (!patient) return fail("Patient not found", 404);
  const allowed = user!.role === "records" || user!.role === "admin" ? ALL_FIELDS : CLINICAL_ONLY;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data, error: err } = cleanPatientInput(b, allowed, false);
  if (err) return fail(err);
  const cols = Object.keys(data);
  if (!cols.length) return fail("Nothing to update");

  if (data.id_no && data.id_no.toLowerCase() !== (patient.id_no ?? "").toLowerCase()) {
    const dup = await query<{ patient_no: string }>("SELECT patient_no FROM patients WHERE lower(id_no) = lower($1) AND id <> $2 AND active = TRUE", [data.id_no, patient.id]);
    if (dup.length) return fail(`Another patient already has this ID number (${dup[0].patient_no})`, 409);
  }
  await query(`UPDATE patients SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(", ")}, updated_at = NOW() WHERE id = $${cols.length + 1}`, [...cols.map((c) => data[c]), patient.id]);
  await audit(user!, "update", "patient", patient.id, cols.join(","));
  return json({ patient: await getPatient(patient.id) });
}
