import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { cleanTriage, getVisit } from "@/lib/visits";
import type { Triage } from "@/lib/visits-types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("nurse", "doctor", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const rows = await query<Triage>(
    `SELECT visit_id, bp_systolic, bp_diastolic, temperature::float AS temperature, pulse, resp_rate, spo2,
            weight::float AS weight, height::float AS height, pain_score, notes FROM triage WHERE visit_id = $1`,
    [id]
  );
  await audit(user!, "view", "triage", id);
  return json({ triage: rows[0] ?? null });
}

// Save vital signs. { ...vitals, notes, priority?, send_to_doctor? }
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("nurse", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const visit = await getVisit(id);
  if (!visit) return fail("Visit not found", 404);
  if (!["registered", "triage", "waiting_doctor"].includes(visit.status)) return fail("Triage is closed for this visit", 409);

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data, error: err } = cleanTriage(b);
  if (err) return fail(err);
  const send = b.send_to_doctor === true;
  if (send && Object.entries(data).every(([k, v]) => k === "notes" || v == null)) return fail("Record at least one vital sign before sending to the doctor");

  await query(
    `INSERT INTO triage (visit_id, bp_systolic, bp_diastolic, temperature, pulse, resp_rate, spo2, weight, height, pain_score, notes, recorded_by, recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
     ON CONFLICT (visit_id) DO UPDATE SET bp_systolic=$2, bp_diastolic=$3, temperature=$4, pulse=$5, resp_rate=$6, spo2=$7,
       weight=$8, height=$9, pain_score=$10, notes=$11, recorded_by=$12, recorded_at=NOW()`,
    [id, data.bp_systolic, data.bp_diastolic, data.temperature, data.pulse, data.resp_rate, data.spo2, data.weight, data.height, data.pain_score, data.notes, user!.id]
  );
  const priority = ["routine", "urgent", "emergency"].includes(String(b.priority)) ? String(b.priority) : visit.priority;
  await query("UPDATE visits SET status = $1, priority = $2 WHERE id = $3", [send ? "waiting_doctor" : "triage", priority, id]);
  await audit(user!, send ? "triage_sent" : "triage_saved", "visit", id, `priority ${priority}`);
  return json({ ok: true, status: send ? "waiting_doctor" : "triage" });
}
