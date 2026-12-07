import { requireRole, fail, json } from "@/lib/auth";
import { getSession, getSessionMessages, canAccessSession, addMessage } from "@/lib/telemed";

export const dynamic = "force-dynamic";

// Poll for new messages: GET /api/telemed/sessions/123/messages?after=456
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("patient", "doctor", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const session = await getSession(id);
  if (!session) return fail("Chat not found", 404);
  if (!canAccessSession(user!, session)) return fail("Forbidden", 403);
  const after = Number(new URL(req.url).searchParams.get("after") || 0) || 0;
  const messages = await getSessionMessages(id, after);
  const fresh = await getSession(id);
  return json({ messages, session: fresh });
}

// Send a message (patient in any of their sessions; doctor only in their assigned doctor-chat).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("patient", "doctor");
  if (error) return error;
  const id = Number((await params).id);
  const session = await getSession(id);
  if (!session) return fail("Chat not found", 404);
  if (!canAccessSession(user!, session)) return fail("Forbidden", 403);
  if (session.channel === "ai") return fail("Use the AI chat endpoint for AI consultations", 400);
  if (session.status !== "active" && session.status !== "waiting") return fail("This chat has ended", 409);
  if (session.status === "waiting" && user!.role === "doctor") return fail("Accept the chat first", 409);
  if (session.status === "active" && session.doctor_id !== user!.id && user!.role === "doctor") return fail("This chat is with another doctor", 403);
  const b = (await req.json().catch(() => ({}))) as { body?: string };
  const body = (b.body || "").trim();
  if (!body) return fail("Type a message first");
  if (body.length > 2000) return fail("Message is too long (2000 characters maximum)");
  await addMessage(id, user!.role, user!.id, body);
  return json({ ok: true });
}
