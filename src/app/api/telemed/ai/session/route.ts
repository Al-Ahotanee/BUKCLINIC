import { requireRole, json } from "@/lib/auth";
import { ensureAiSession, getSession, canAccessSession } from "@/lib/telemed";

export const dynamic = "force-dynamic";

// Patient: open (or resume) their AI health-assistant consultation.
export async function POST() {
  const { user, error } = await requireRole("patient");
  if (error) return error;
  const { sessionId, created } = await ensureAiSession(user!.id);
  const session = await getSession(sessionId);
  return json({ session, created });
}
