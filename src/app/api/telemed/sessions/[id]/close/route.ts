import { query } from "@/lib/db";
import { requireRole, fail, json } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSession, canAccessSession, addSystemMessage } from "@/lib/telemed";

export const dynamic = "force-dynamic";

// Either party ends the chat. Patients may also abandon a waiting chat (cancel).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("patient", "doctor");
  if (error) return error;
  const id = Number((await params).id);
  const session = await getSession(id);
  if (!session) return fail("Chat not found", 404);
  if (!canAccessSession(user!, session)) return fail("Forbidden", 403);
  if (session.status === "closed" || session.status === "abandoned") return json({ ok: true });

  const b = (await req.json().catch(() => ({}))) as { reason?: string };
  const wasWaiting = session.status === "waiting";
  const status = wasWaiting && user!.role === "patient" ? "abandoned" : "closed";
  const reason = (b.reason || "").slice(0, 120) || (wasWaiting ? "cancelled while waiting" : "chat ended");
  await query("UPDATE chat_sessions SET status = $1, closed_at = NOW(), closed_reason = $2 WHERE id = $3", [status, reason, id]);
  await addSystemMessage(id, user!.role === "patient" ? "The patient left the chat." : "The doctor ended the chat.");
  await audit(user!, wasWaiting ? "chat_cancel" : "chat_end", "chat_session", id, reason);
  return json({ ok: true, status });
}
