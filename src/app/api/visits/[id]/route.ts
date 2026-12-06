import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getVisit } from "@/lib/visits";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const visit = await getVisit(Number((await params).id));
  if (!visit) return fail("Visit not found", 404);
  await audit(user!, "view", "visit", visit.id);
  return json({ visit });
}

// PATCH { action: "start_triage" | "start_consultation" | "cancel" | "set_priority" | "assign_doctor", priority?, doctor_id? }
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("records", "nurse", "doctor", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const visit = await getVisit(id);
  if (!visit) return fail("Visit not found", 404);
  if (visit.status === "completed" || visit.status === "cancelled") return fail(`This visit is already ${visit.status}`, 409);
  const b = (await req.json().catch(() => ({}))) as { action?: string; priority?: string; doctor_id?: number };

  switch (b.action) {
    case "start_triage":
      if (user!.role !== "nurse" && user!.role !== "admin") return fail("Only nurses can start triage", 403);
      if (visit.status === "registered") await query("UPDATE visits SET status = 'triage' WHERE id = $1", [id]);
      break;
    case "start_consultation":
      if (user!.role !== "doctor") return fail("Only doctors can start a consultation", 403);
      if (visit.doctor_id && visit.doctor_id !== user!.id) return fail(`This visit is assigned to ${visit.doctor_name ?? "another doctor"}`, 409);
      if (["registered", "triage", "waiting_doctor"].includes(visit.status)) {
        await query("UPDATE visits SET status = 'in_consultation', doctor_id = $1 WHERE id = $2", [user!.id, id]);
      }
      break;
    case "cancel":
      if (user!.role === "doctor") return fail("Doctors cannot cancel check-ins", 403);
      if (visit.status === "in_consultation") return fail("A consultation is in progress", 409);
      await query("UPDATE visits SET status = 'cancelled', closed_at = NOW() WHERE id = $1", [id]);
      break;
    case "set_priority":
      if (!["routine", "urgent", "emergency"].includes(b.priority || "")) return fail("Invalid priority");
      await query("UPDATE visits SET priority = $1 WHERE id = $2", [b.priority, id]);
      break;
    case "assign_doctor": {
      const d = await query("SELECT id FROM users WHERE id = $1 AND role = 'doctor' AND active = TRUE", [Number(b.doctor_id)]);
      if (!d.length) return fail("Doctor not found", 404);
      await query("UPDATE visits SET doctor_id = $1 WHERE id = $2", [Number(b.doctor_id), id]);
      break;
    }
    default:
      return fail("Unknown action");
  }
  await audit(user!, b.action!, "visit", id, b.priority || (b.doctor_id ? `doctor ${b.doctor_id}` : undefined));
  return json({ ok: true });
}
