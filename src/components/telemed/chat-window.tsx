"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  faArrowLeft,
  faRobot,
  faCircle,
  faPaperPlane,
  faStethoscope,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { api, initials, type SessionUser } from "@/lib/api";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseDbTime, type ChatMessage, type ChatSessionSummary } from "@/lib/telemed-types";

const POLL_MS = 3000;

interface SessionDetail extends ChatSessionSummary {
  patient_photo: string | null;
  doctor_online?: boolean;
}

/**
 * The immersive telemedicine chat window: full viewport height, own top bar,
 * live polling for new messages and status changes. Used for both channels
 * (doctor chat and AI assistant) and both sides (patient and doctor).
 */
export function ChatWindow({ user, sessionId }: { user: SessionUser; sessionId: number }) {
  const router = useRouter();
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [doctorsOnline, setDoctorsOnline] = useState(0);
  const [error, setError] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const lastId = useRef(0);
  const [loaded, setLoaded] = useState(false);

  const isAi = session?.channel === "ai";
  const me = (m: ChatMessage) =>
    (m.sender_role === "patient" && user.role === "patient") || (m.sender_role === "doctor" && user.role === "doctor");
  const isDoctorWaiting = user.role === "doctor" && session?.channel === "doctor" && session.status === "waiting";
  const canType =
    !!session &&
    (session.status === "active" || (session.status === "waiting" && user.role === "patient")) &&
    !isDoctorWaiting;

  const scrollToBottom = useCallback((smooth = true) => {
    bottom.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
  }, []);

  // Initial load
  useEffect(() => {
    let alive = true;
    api<{ session: SessionDetail; messages: ChatMessage[] }>(`/api/telemed/sessions/${sessionId}`).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setSession(r.data.session);
      setMessages(r.data.messages);
      lastId.current = r.data.messages.at(-1)?.id ?? 0;
      setLoaded(true);
      setTimeout(() => scrollToBottom(false), 50);
    });
    return () => {
      alive = false;
    };
  }, [sessionId, scrollToBottom]);

  // Message + status polling
  useEffect(() => {
    if (error) return;
    const t = setInterval(async () => {
      const r = await api<{ messages: ChatMessage[]; session: ChatSessionSummary }>(
        `/api/telemed/sessions/${sessionId}/messages?after=${lastId.current}`
      );
      if (!r.ok) return;
      setSession((prev) => (prev ? { ...prev, ...r.data.session } : prev));
      if (r.data.messages.length) {
        setMessages((prev) => [...prev, ...r.data.messages]);
        lastId.current = r.data.messages.at(-1)!.id;
        setTimeout(() => scrollToBottom(), 60);
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [sessionId, error, scrollToBottom]);

  // Presence: patients watch the online-doctor count while waiting; doctors keep their heartbeat alive.
  useEffect(() => {
    const beat = async () => {
      const r = await api<{ online_doctors: number }>("/api/presence");
      if (r.ok) setDoctorsOnline(r.data.online_doctors);
      if (user.role === "doctor") await api("/api/presence", { method: "POST", body: {} });
    };
    beat();
    const t = setInterval(beat, 25_000);
    return () => clearInterval(t);
  }, [user.role]);

  async function send() {
    const body = text.trim();
    if (!body || !canType || sending) return;
    setSending(true);
    const optimistic: ChatMessage = {
      id: -Date.now(),
      session_id: sessionId,
      sender_role: user.role === "doctor" ? "doctor" : "patient",
      sender_id: user.id,
      body,
      created_at: new Date().toISOString(),
    };
    if (!isAi) {
      setMessages((prev) => [...prev, optimistic]);
      setText("");
    }
    try {
      if (isAi) {
        const r = await api<{ messages?: ChatMessage[]; configured?: boolean }>("/api/telemed/ai/chat", {
          method: "POST",
          body: { session_id: sessionId, message: body },
        });
        setText("");
        if (r.data.messages) {
          setMessages(r.data.messages);
          lastId.current = r.data.messages.at(-1)?.id ?? lastId.current;
          setTimeout(() => scrollToBottom(), 60);
        } else if (!r.ok) {
          toast.error(r.error || "The assistant did not answer");
        }
      } else {
        const r = await api(`/api/telemed/sessions/${sessionId}/messages`, { method: "POST", body: { body } });
        if (!r.ok) {
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          toast.error(r.error);
        }
      }
    } finally {
      setSending(false);
    }
  }

  async function closeChat() {
    const r = await api(`/api/telemed/sessions/${sessionId}/close`, { method: "POST", body: {} });
    if (!r.ok) return toast.error(r.error);
    toast.success("Chat ended");
    router.push("/consult");
  }

  async function switchToAi() {
    const r = await api<{ session: ChatSessionSummary }>("/api/telemed/ai/session", { method: "POST", body: {} });
    if (!r.ok) return toast.error(r.error);
    router.push(`/consult/chat?session=${r.data.session.id}`);
  }

  async function review(verdict: "self_care_ok" | "needs_in_person") {
    setReviewing(true);
    const r = await api<{ session: ChatSessionSummary }>("/api/telemed/ai/review", {
      method: "POST",
      body: { session_id: sessionId, verdict, note: reviewNote },
    });
    setReviewing(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(verdict === "needs_in_person" ? "Marked: patient should come in" : "Marked: self-care approved");
    setSession((prev) => (prev ? { ...prev, ...r.data.session } : prev));
    setReviewNote("");
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button asChild>
          <Link href="/consult">
            <FontAwesomeIcon icon={faArrowLeft} className="h-3.5 w-3.5" /> Back to telemedicine
          </Link>
        </Button>
      </div>
    );
  }

  const statusBadge = () => {
    if (!session) return null;
    if (session.status === "waiting")
      return <Badge className="bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100">Waiting for a doctor</Badge>;
    if (session.status === "active")
      return <Badge className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{isAi ? "AI consultation" : "Live chat"}</Badge>;
    return <Badge variant="secondary">Ended</Badge>;
  };

  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Top bar */}
      <header className="flex h-16 shrink-0 items-center gap-3 border-b-2 border-b-primary/60 bg-background px-4">
        <Button variant="ghost" size="icon" className="h-9 w-9" asChild aria-label="Back to telemedicine">
          <Link href="/consult">
            <FontAwesomeIcon icon={faArrowLeft} className="h-4 w-4" />
          </Link>
        </Button>
        <Avatar className="h-10 w-10 border">
          {session?.patient_photo && user.role !== "patient" ? <AvatarImage src={session.patient_photo} alt="" /> : null}
          <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
            {session ? (isAi ? <FontAwesomeIcon icon={faRobot} className="h-4 w-4" /> : initials(user.role === "patient" ? session.doctor_name || "Dr" : session.patient_name)) : "…"}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">
            {session ? (user.role === "patient" ? (isAi ? "AI health assistant" : session.doctor_name || "Next available doctor") : session.patient_name) : "Loading…"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {session ? (isAi ? "General guidance only — not a diagnosis" : `Session #${session.id}${session.patient_no ? ` · ${session.patient_no}` : ""}`) : ""}
          </p>
        </div>
        {statusBadge()}
        {session && session.status !== "closed" && session.status !== "abandoned" && (
          <Button variant="outline" size="sm" onClick={closeChat} className="ml-1">
            <FontAwesomeIcon icon={faXmark} className="h-3.5 w-3.5" /> End chat
          </Button>
        )}
      </header>

      {/* Waiting banner (patient, doctor channel, waiting) */}
      {session?.status === "waiting" && user.role === "patient" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <span>
            <FontAwesomeIcon icon={faCircle} className="mr-2 h-2 w-2 animate-pulse text-amber-600" />
            You are in the queue — {doctorsOnline} doctor{doctorsOnline === 1 ? "" : "s"} online. Your messages are saved for the doctor.
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" onClick={switchToAi}>
              <FontAwesomeIcon icon={faRobot} className="mr-1.5 h-3.5 w-3.5" /> Ask the AI assistant instead
            </Button>
            <Button size="sm" variant="ghost" onClick={closeChat}>
              Cancel
            </Button>
          </span>
        </div>
      )}

      {/* Doctor review bar (AI session, doctor/admin side) */}
      {isAi && (user.role === "doctor" || user.role === "admin") && (
        <div className="border-b bg-card px-4 py-3">
          {session?.ai_verdict ? (
            <p className="text-sm">
              <Badge variant="secondary" className="mr-2">
                {session.ai_verdict === "needs_in_person" ? "Doctor asked the patient to come in" : "Self-care approved"}
              </Badge>
              Reviewed by {session.ai_reviewer_name}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Doctor review:</span>
              <input
                className="h-8 min-w-52 flex-1 rounded-md border bg-background px-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
                placeholder="Optional note for the patient's record"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
              <Button size="sm" disabled={reviewing} onClick={() => review("self_care_ok")}>
                Approve self-care
              </Button>
              <Button size="sm" variant="outline" disabled={reviewing} onClick={() => review("needs_in_person")}>
                <FontAwesomeIcon icon={faStethoscope} className="mr-1.5 h-3.5 w-3.5" /> Call patient in
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Messages */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {!loaded && <p className="py-10 text-center text-sm text-muted-foreground">Loading conversation…</p>}
          {messages.map((m) => {
            if (m.sender_role === "system") {
              return (
                <p key={m.id} className="mx-auto my-1 rounded-full border bg-muted px-3 py-1 text-center text-xs text-muted-foreground">
                  {m.body}
                </p>
              );
            }
            const mine = me(m);
            return (
              <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm",
                    mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border bg-card"
                  )}
                >
                  {!mine && m.sender_role !== "patient" && (
                    <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide opacity-70">
                      <FontAwesomeIcon icon={m.sender_role === "ai" ? faRobot : faStethoscope} className="h-3 w-3" />
                      {m.sender_role === "ai" ? "AI assistant" : "Doctor"}
                    </p>
                  )}
                  {!mine && m.sender_role === "patient" && user.role !== "patient" && (
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wide opacity-70">{session?.patient_name}</p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={cn("mt-1 text-right text-[10px]", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    {parseDbTime(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={bottom} />
        </div>
      </div>

      {/* Composer */}
      <footer className="shrink-0 border-t bg-card px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          {isDoctorWaiting ? (
            <p className="flex-1 py-2 text-center text-sm text-muted-foreground">Accept this chat to start replying.</p>
          ) : session && session.status === "closed" ? (
            <p className="flex-1 py-2 text-center text-sm text-muted-foreground">
              This chat has ended.{" "}
              {user.role === "patient" && (
                <Link className="font-semibold text-primary underline" href="/consult">
                  Start a new consultation
                </Link>
              )}
            </p>
          ) : (
            <>
              <textarea
                className="max-h-36 min-h-11 flex-1 resize-none rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
                rows={1}
                placeholder={isAi ? "Describe your symptoms for the AI assistant…" : "Type your message…"}
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                disabled={!canType || sending}
              />
              <Button className="h-11 px-4" disabled={!canType || sending || !text.trim()} onClick={send} aria-label="Send message">
                {sending ? "…" : <FontAwesomeIcon icon={faPaperPlane} className="h-4 w-4" />}
              </Button>
            </>
          )}
        </div>
        {isAi && user.role === "patient" && (
          <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-muted-foreground">
            The AI assistant provides general health guidance only — it does not diagnose or prescribe. A doctor reviews AI consultations.
          </p>
        )}
      </footer>
    </div>
  );
}
