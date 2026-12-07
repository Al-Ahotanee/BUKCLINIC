import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { createDoctorSession, sessionsFor, getSession } from "@/lib/telemed";
import type { ChatSessionSummary } from "@/lib/telemed-types";

export const dynamic = "force-dynamic";

// Role-aware session list: patients see their consultations, doctors see their queue + chats + AI reviews, admin sees all.
export async function GET() {
  const { user, error } = await requireRole("patient", "doctor", "admin");
  if (error) return error;
  const sessions = await sessionsFor(user!);
  return json({ sessions });
}

// Patient: start a chat with a doctor (auto-routed to a free online doctor, or queued).
export async function POST() {
  const { user, error } = await requireRole("patient");
  if (error) return error;
  const { existing, sessionId } = await createDoctorSession(user!.id);
  if (!existing) await audit(user!, "chat_start", "chat_session", sessionId, "doctor chat requested");
  const session = await getSession(sessionId);
  const waiting = session && session.status === "waiting";
  if (waiting) {
    const q = await query<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM chat_sessions WHERE status = 'waiting' AND id <= $1",
      [sessionId]
    );
    return json({ session, queue_position: q[0].n });
  }
  return json({ session, queue_position: 0 });
}
