import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { heartbeat, onlineDoctors, assignWaitingSessions } from "@/lib/telemed";
import type { PresenceInfo } from "@/lib/telemed-types";

export const dynamic = "force-dynamic";

// Any logged-in user: who is online. Patients see free doctors; doctors also see their own state.
export async function GET() {
  const { user, error } = await requireRole("patient", "records", "nurse", "doctor", "lab", "pharmacist", "admin");
  if (error) return error;
  const doctors = await onlineDoctors();
  let me: PresenceInfo["me"] = null;
  if (user!.role === "doctor") {
    const [row] = await query<{ last_seen: string; accepting_chats: boolean }>(
      "SELECT last_seen::text AS last_seen, accepting_chats FROM user_presence WHERE user_id = $1",
      [user!.id]
    );
    me = row
      ? { online: Date.now() - new Date(row.last_seen.replace(" ", "T") + "Z").getTime() < 90_000, accepting_chats: row.accepting_chats }
      : { online: false, accepting_chats: true };
  }
  const body: PresenceInfo = { online_doctors: doctors.length, doctors: doctors.map((d) => ({ id: d.id, name: d.name, specialization: d.specialization })), me };
  return json(body);
}

// Doctor heartbeat (also other staff keeping presence fresh). Every ~25 s from the telemedicine pages.
export async function POST(req: Request) {
  const { user, error } = await requireRole("patient", "records", "nurse", "doctor", "lab", "pharmacist", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { accepting_chats?: boolean };
  const accepting = user!.role === "doctor" ? b.accepting_chats !== false : false;
  await heartbeat(user!.id, accepting);
  let assigned: number | null = null;
  if (user!.role === "doctor" && accepting) {
    assigned = await assignWaitingSessions(user!.id);
  }
  const doctors = await onlineDoctors();
  return json({ ok: true, assigned_session_id: assigned, online_doctors: doctors.length });
}
