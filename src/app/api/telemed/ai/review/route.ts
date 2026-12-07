import { query } from "@/lib/db";
import { requireRole, fail, json } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSession, addSystemMessage } from "@/lib/telemed";

export const dynamic = "force-dynamic";

// Doctor / admin: review an AI consultation — the safety gate before any of its advice is acted on.
// verdict: 'self_care_ok' (safe to continue self-care) or 'needs_in_person' (call the patient in).
export async function POST(req: Request) {
  const { user, error } = await requireRole("doctor", "admin");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { session_id?: number; verdict?: string; note?: string };
  const sessionId = Number(b.session_id) || 0;
  const verdict = b.verdict === "needs_in_person" ? "needs_in_person" : b.verdict === "self_care_ok" ? "self_care_ok" : "";
  const note = (b.note || "").trim().slice(0, 500);
  if (!sessionId) return fail("Which consultation?");
  const session = await getSession(sessionId);
  if (!session) return fail("Chat not found", 404);
  if (session.channel !== "ai") return fail("Only AI consultations are reviewed here", 400);
  if (!verdict) return fail("Choose a verdict: self_care_ok or needs_in_person");

  await query("UPDATE chat_sessions SET ai_verdict = $1, ai_reviewed_by = $2, ai_reviewed_at = NOW() WHERE id = $3", [verdict, user!.id, sessionId]);
  const line = verdict === "needs_in_person"
    ? "A doctor reviewed this consultation and asks the patient to come to the clinic."
    : "A doctor reviewed this consultation and approved the self-care guidance.";
  await addSystemMessage(sessionId, note ? `${line} Note: ${note}` : line);
  await audit(user!, "ai_review", "chat_session", sessionId, `${verdict}${note ? ` — ${note.slice(0, 120)}` : ""}`);
  return json({ ok: true, session: await getSession(sessionId) });
}
