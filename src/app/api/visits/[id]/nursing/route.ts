import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { text } from "@/lib/consultation";
import { isoTs } from "@/lib/prescriptions";
import { NOTE_TYPES, type NursingNote } from "@/lib/nursing-types";

export const dynamic = "force-dynamic";

// Nursing notes of a visit. Clinical staff only (never patients). Notes are append-only: they are part of the legal record.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("nurse", "doctor", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const rows = await query<NursingNote>(
    `SELECT n.id, n.note_type, n.note, u.name AS nurse_name, n.created_at::text AS created_at
     FROM nursing_notes n LEFT JOIN users u ON u.id = n.created_by WHERE n.visit_id = $1 ORDER BY n.id`,
    [id]
  );
  await audit(user!, "view", "nursing_notes", id);
  return json({ notes: rows.map((r) => ({ ...r, created_at: isoTs(r.created_at) })) });
}

// POST { note_type, note }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("nurse", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const [v] = await query<{ patient_id: number; status: string }>("SELECT patient_id, status FROM visits WHERE id = $1", [id]);
  if (!v) return fail("Visit not found", 404);
  if (v.status === "cancelled") return fail("This visit was cancelled", 409);
  const b = (await req.json().catch(() => ({}))) as { note_type?: string; note?: string };
  const type = (NOTE_TYPES as readonly string[]).includes(b.note_type ?? "") ? (b.note_type as string) : "observation";
  const note = text(b.note, 2000);
  if (note.length < 3) return fail("Write the note");
  const [row] = await query<{ id: number }>("INSERT INTO nursing_notes (visit_id, patient_id, note_type, note, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id", [id, v.patient_id, type, note, user!.id]);
  await audit(user!, "add_nursing_note", "visit", id, type);
  return json({ ok: true, id: row.id }, 201);
}
