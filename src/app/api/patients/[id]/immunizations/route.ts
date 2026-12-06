import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { isValidDate, nowLagos } from "@/lib/slots";
import { getPatient } from "@/lib/patients";
import { text } from "@/lib/consultation";

export const dynamic = "force-dynamic";

// Nurse / doctor: record a vaccination for the patient.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("nurse", "doctor");
  if (error) return error;
  const id = Number((await params).id);
  const patient = Number.isInteger(id) ? await getPatient(id) : undefined;
  if (!patient) return fail("Patient not found", 404);

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const vaccine = text(b.vaccine, 100);
  if (!vaccine) return fail("Enter the vaccine name");
  const given = text(b.date_given, 10) || nowLagos().date;
  if (!isValidDate(given)) return fail("Enter a valid date given");
  if (given > nowLagos().date) return fail("Date given cannot be in the future");
  const nextDue = text(b.next_due, 10) || null;
  if (nextDue && !isValidDate(nextDue)) return fail("Enter a valid next-due date");
  if (nextDue && nextDue < given) return fail("Next due date cannot be before the date given");

  const [row] = await query<{ id: number }>(
    `INSERT INTO immunizations (patient_id, vaccine, dose, date_given, batch_no, next_due, notes, given_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [id, vaccine, text(b.dose, 40) || null, given, text(b.batch_no, 60) || null, nextDue, text(b.notes, 300) || null, user!.id]
  );
  await audit(user!, "immunization_added", "patient", id, vaccine);
  return json({ ok: true, id: row.id });
}

// Nurse / doctor / admin: remove an entry recorded by mistake. ?entry=<immunization id>
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("nurse", "doctor", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const entry = Number(new URL(req.url).searchParams.get("entry"));
  if (!Number.isInteger(id) || !Number.isInteger(entry)) return fail("Entry not found", 404);
  const rows = await query<{ id: number }>("DELETE FROM immunizations WHERE id = $1 AND patient_id = $2 RETURNING id", [entry, id]);
  if (!rows.length) return fail("Entry not found", 404);
  await audit(user!, "immunization_removed", "patient", id, `entry ${entry}`);
  return json({ ok: true });
}
