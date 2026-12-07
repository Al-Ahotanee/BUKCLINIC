// Shared telemedicine types (API responses + client state).
// Type aliases (not interfaces) so they satisfy the db query() Row constraint.

export type ChatChannel = "doctor" | "ai";
export type ChatSessionStatus = "waiting" | "active" | "closed" | "abandoned";
export type ChatSenderRole = "patient" | "doctor" | "ai" | "system";
export type AiVerdict = "self_care_ok" | "needs_in_person";

export type ChatMessage = {
  id: number;
  session_id: number;
  sender_role: ChatSenderRole;
  sender_id: number | null;
  body: string;
  created_at: string;
};

export type ChatSessionSummary = {
  id: number;
  patient_id: number;
  doctor_id: number | null;
  channel: ChatChannel;
  status: ChatSessionStatus;
  created_at: string;
  answered_at: string | null;
  closed_at: string | null;
  patient_name: string;
  patient_no: string | null;
  doctor_name: string | null;
  last_message: string | null;
  last_at: string | null;
  message_count: number;
  ai_verdict: AiVerdict | null;
  ai_reviewed_at: string | null;
  ai_reviewer_name: string | null;
};

export type ChatSessionDetail = ChatSessionSummary & {
  doctor_online: boolean;
  patient_photo: string | null;
  messages: ChatMessage[];
};

export type PresenceInfo = {
  online_doctors: number;
  doctors: { id: number; name: string; specialization: string | null }[];
  me: { online: boolean; accepting_chats: boolean } | null;
};

export const AI_ASSISTANT_NAME = "BUK Clinic AI health assistant";

/**
 * Parses a PostgreSQL timestamptz text value reliably: "2026-12-07 06:32:11.944+00",
 * "...+01", "...+0100", ISO with Z, or offset-free text (treated as UTC).
 */
export function parseDbTime(v: string): Date {
  if (!v) return new Date(NaN);
  let s = v.trim().replace(" ", "T");
  if (/Z$/i.test(s)) return new Date(s);
  const m = s.match(/([+-])(\d{2})(?::?(\d{2}))?$/);
  if (m && s.length > 10) {
    // normalise a trailing +HH / +HHMM offset to +HH:MM
    return new Date(s.slice(0, m.index) + `${m[1]}${m[2]}:${m[3] ?? "00"}`);
  }
  return new Date(s + "Z");
}

export function chatChannelLabel(channel: ChatChannel): string {
  return channel === "ai" ? "AI health assistant" : "Doctor chat";
}
