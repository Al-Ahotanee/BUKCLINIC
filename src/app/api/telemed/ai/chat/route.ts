import { requireRole, fail, json } from "@/lib/auth";
import { audit } from "@/lib/audit";
import {
  getSession, getSessionMessages, canAccessSession, addMessage,
  ensureAiSession, callAi, aiConfig, aiNotConfiguredMessage,
  AI_MAX_MESSAGE_LEN, AI_MAX_SESSION_MESSAGES, AI_SCOPE_REFUSAL,
} from "@/lib/telemed";
import { checkAiScope } from "@/lib/ai-scope";

export const dynamic = "force-dynamic";
export const maxDuration = 30; // Gemini can take a while; Vercel default would cut it off.

// Patient: send a message to the AI health assistant (counselling only — no prescriptions).
// Providers: Gemini first, automatic Groq fallback (quota/busy/outage). With no
// GEMINI_API_KEY and no GROQ_API_KEY configured the reply is a clear system notice.
export async function POST(req: Request) {
  const { user, error } = await requireRole("patient");
  if (error) return error;
  const b = (await req.json().catch(() => ({}))) as { session_id?: number; message?: string };
  const message = (b.message || "").trim();
  if (!message) return fail("Type your question first");
  if (message.length > AI_MAX_MESSAGE_LEN) return fail(`Message is too long (${AI_MAX_MESSAGE_LEN} characters maximum)`);

  // Resolve the session: explicit id, or the patient's open AI session (created on demand).
  let sessionId = Number(b.session_id) || 0;
  if (sessionId) {
    const s = await getSession(sessionId);
    if (!s) return fail("Chat not found", 404);
    if (!canAccessSession(user!, s)) return fail("Forbidden", 403);
    if (s.channel !== "ai") return fail("This is not an AI consultation", 400);
    if (s.status !== "active") return fail("This consultation has ended", 409);
  } else {
    sessionId = (await ensureAiSession(user!.id)).sessionId;
  }

  const history = await getSessionMessages(sessionId);
  const conversational = history.filter((m) => m.sender_role !== "system");
  if (conversational.length >= AI_MAX_SESSION_MESSAGES) {
    await addMessage(sessionId, "system", null, "This consultation reached its message limit. Start a new AI consult or chat with a doctor for anything further.");
    return json({ ok: false, error: "This consultation reached its message limit", capped: true, messages: await getSessionMessages(sessionId) });
  }

  await addMessage(sessionId, "patient", user!.id, message);

  // Health-only scope: clearly off-topic questions (politics, sport, betting, …)
  // get the fixed refusal WITHOUT calling Gemini/Groq — works even with no AI key
  // configured and saves free-tier quota. Subtler off-topic questions are refused
  // by the model itself (rule 0 of aiSystemPrompt).
  const scope = checkAiScope(message);
  if (!scope.inScope) {
    await addMessage(sessionId, "ai", null, AI_SCOPE_REFUSAL);
    await audit(user!, "ai_offtopic", "chat_session", sessionId, `${message.slice(0, 70)} [blocked: ${scope.matched}]`);
    return json({ ok: true, configured: aiConfig().enabled, provider: "scope_guard", off_topic: true, messages: await getSessionMessages(sessionId) });
  }

  const cfg = aiConfig();
  if (!cfg.enabled) {
    const notice = aiNotConfiguredMessage();
    await addMessage(sessionId, "system", null, notice);
    return json({ ok: true, configured: false, messages: await getSessionMessages(sessionId) });
  }

  try {
    const all = await getSessionMessages(sessionId);
    const { reply, provider } = await callAi(all);
    await addMessage(sessionId, "ai", null, reply);
    await audit(user!, "ai_consult", "chat_session", sessionId, `${message.slice(0, 70)} [${provider}]`);
    return json({ ok: true, configured: true, provider, messages: await getSessionMessages(sessionId) });
  } catch (e) {
    // callAi() already aggregates SHORT per-provider reasons (e.g. "Gemini 503 —
    // high demand · Groq fallback not configured (GROQ_API_KEY missing)"). Show
    // them — the old 160-char slice hid the Groq half of every combined failure.
    const detail = e instanceof Error ? e.message : "The AI service did not respond";
    await addMessage(sessionId, "system", null, `The AI assistant could not answer just now (${detail.slice(0, 300)}). Please try again or start a doctor chat.`);
    return json({ ok: false, error: "The AI assistant could not answer. Try again.", detail: detail.slice(0, 300), messages: await getSessionMessages(sessionId) }, 502);
  }
}
