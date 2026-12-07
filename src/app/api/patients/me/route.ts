import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { PATIENT_COLUMNS_WITH_PHOTO } from "@/lib/patients";
import type { Patient } from "@/lib/patients-types";

export const dynamic = "force-dynamic";

// A patient reads their own record (photo included — the profile page shows it).
export async function GET() {
  const { user, error } = await requireRole("patient");
  if (error) return error;
  const rows = await query<Patient>(`SELECT ${PATIENT_COLUMNS_WITH_PHOTO} FROM patients p WHERE p.user_id = $1`, [user!.id]);
  if (!rows[0]) return fail("No patient record found for this account", 404);
  return json({ patient: rows[0] });
}
