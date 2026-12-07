import { query } from "@/lib/db";
import { requireRole, fail, json } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSession, addSystemMessage } from "@/lib/telemed";

export const dynamic = "force-dynamic";

// Doctor: pick up the oldest waiting chat (the heartbeat auto-assigns too; this is the manual queue action).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("doctor");
  if (error) return error;
  const id = Number((await params).id);
  const session = await getSession(id);
  if (!session) return fail("Chat not found", 404);
  if (session.channel === "ai") return fail("AI consultations are reviewed, not accepted", 400);
  if (session.status !== "waiting") return fail("This chat is no longer waiting", 409);
  const busy = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM chat_sessions WHERE doctor_id = $1 AND status = 'active'", [user!.id]);
  if (busy[0].n > 0) return fail("Finish your active chat first", 409);
  const assigned = await query<{ id: number }>(
    "UPDATE chat_sessions SET status = 'active', doctor_id = $1, answered_at = NOW() WHERE id = $2 AND status = 'waiting' RETURNING id",
    [user!.id, id]
  );
  if (!assigned.length) return fail("Another doctor took this chat", 409);
  const [doctor] = await query<{ name: string }>("SELECT name FROM users WHERE id = $1", [user!.id]);
  await addSystemMessage(id, `${doctor?.name ?? "The doctor"} joined the conversation.`);
  await audit(user!, "chat_accept", "chat_session", id);
  return json({ ok: true, session: await getSession(id) });
}
