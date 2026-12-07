import { requireRole, fail, json } from "@/lib/auth";
import { getSession, getSessionMessages, canAccessSession, onlineDoctors } from "@/lib/telemed";

export const dynamic = "force-dynamic";

// Session detail with the initial message history (last 200).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireRole("patient", "doctor", "admin");
  if (error) return error;
  const id = Number((await params).id);
  const session = await getSession(id);
  if (!session) return fail("Chat not found", 404);
  if (!canAccessSession(user!, session)) return fail("Forbidden", 403);
  const messages = await getSessionMessages(id);
  const doctors = await onlineDoctors();
  return json({
    session: {
      ...session,
      doctor_online: session.doctor_id != null && doctors.some((d) => d.id === session.doctor_id),
    },
    messages,
  });
}
