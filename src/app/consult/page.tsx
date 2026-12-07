"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  faArrowLeft,
  faRobot,
  faCircle,
  faComments,
  faHeadset,
  faStethoscope,
  faUserClock,
  faVideo,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { api, initials, type SessionUser } from "@/lib/api";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/site/logo";
import { cn } from "@/lib/utils";
import { parseDbTime, type ChatSessionSummary, type PresenceInfo } from "@/lib/telemed-types";

/**
 * Telemedicine hub. Patients: the three consultation channels + their history.
 * Doctors / admins: the live chat console — queue, conversations, AI reviews.
 */
export default function ConsultPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [presence, setPresence] = useState<PresenceInfo | null>(null);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [starting, setStarting] = useState("");
  const [accepting, setAccepting] = useState(true);

  const router = useRouter();
  const isDoctor = user?.role === "doctor" || user?.role === "admin";

  useEffect(() => {
    api<{ user: SessionUser }>("/api/auth/me").then((r) => {
      if (r.ok) setUser(r.data.user);
      else window.location.href = "/login";
    });
  }, []);

  const refresh = async () => {
    const p = await api<PresenceInfo>("/api/presence");
    if (p.ok) setPresence(p.data);
    if (user && (user.role === "patient" || user.role === "doctor" || user.role === "admin")) {
      const s = await api<{ sessions: ChatSessionSummary[] }>("/api/telemed/sessions");
      if (s.ok) setSessions(s.data.sessions);
    }
  };

  useEffect(() => {
    if (!user) return;
    const first = setTimeout(refresh, 0); // deferred: no synchronous setState inside the effect body
    const t = setInterval(refresh, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [user?.id, user?.role]);

  // Doctor heartbeat while the console is open
  useEffect(() => {
    if (user?.role !== "doctor") return;
    const beat = async () => {
      const r = await api<{ assigned_session_id: number | null }>("/api/presence", {
        method: "POST",
        body: { accepting_chats: accepting },
      });
      if (r.ok && r.data.assigned_session_id) {
        toast.success("A waiting patient was routed to you");
        refresh();
      }
    };
    beat();
    const t = setInterval(beat, 25_000);
    return () => clearInterval(t);
  }, [user?.role, accepting]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <p className="text-sm font-medium">Loading telemedicine…</p>
      </div>
    );
  }

  async function startDoctorChat() {
    setStarting("doctor");
    const r = await api<{ session: ChatSessionSummary; queue_position: number }>("/api/telemed/sessions", { method: "POST", body: {} });
    setStarting("");
    if (!r.ok) return toast.error(r.error);
    router.push(`/consult/chat?session=${r.data.session.id}`);
  }

  async function startAiChat() {
    setStarting("ai");
    const r = await api<{ session: ChatSessionSummary }>("/api/telemed/ai/session", { method: "POST", body: {} });
    setStarting("");
    if (!r.ok) return toast.error(r.error);
    router.push(`/consult/chat?session=${r.data.session.id}`);
  }

  async function acceptChat(id: number) {
    const r = await api(`/api/telemed/sessions/${id}/accept`, { method: "POST", body: {} });
    if (!r.ok) return toast.error(r.error);
    router.push(`/consult/chat?session=${id}`);
  }

  const waiting = sessions.filter((s) => s.channel === "doctor" && s.status === "waiting");
  const active = sessions.filter((s) => s.channel === "doctor" && s.status === "active");
  const aiPending = sessions.filter((s) => s.channel === "ai" && s.status === "active" && !s.ai_reviewed_at);
  const mySessions = isDoctor ? [] : sessions.filter((s) => s.status !== "abandoned");

  const timeAgo = (iso: string | null) => {
    if (!iso) return "";
    const mins = Math.round((Date.now() - parseDbTime(iso).getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} h ago`;
    return `${Math.round(hours / 24)} d ago`;
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b-2 border-b-primary/60 bg-background/85 px-4 backdrop-blur-lg sm:px-6">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard">
            <FontAwesomeIcon icon={faArrowLeft} className="h-3.5 w-3.5" /> Dashboard
          </Link>
        </Button>
        <div className="flex items-center gap-2.5">
          <Logo />
        </div>
        <h1 className="hidden text-[15px] font-bold tracking-tight sm:block">Telemedicine</h1>
        <div className="ml-auto flex items-center gap-2">
          {presence && (
            <Badge variant="outline" className="gap-1.5 font-normal">
              <FontAwesomeIcon icon={faCircle} className={cn("h-2 w-2", presence.online_doctors > 0 ? "text-emerald-500" : "text-muted-foreground")} />
              {presence.online_doctors} doctor{presence.online_doctors === 1 ? "" : "s"} online
            </Badge>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {!isDoctor ? (
          <>
            {/* Patient: three consultation channels */}
            <div className="grid gap-5 md:grid-cols-3">
              <ChannelCard
                icon={faVideo}
                tone="sky"
                title="Video consultation"
                desc="Book a scheduled video appointment with a doctor and join the call right from your appointments page."
                action="Go to appointments"
                onClick={() => router.push("/dashboard")}
              />
              <ChannelCard
                icon={faComments}
                tone="teal"
                title="Chat with a doctor"
                desc={
                  presence?.online_doctors
                    ? `${presence.online_doctors} doctor${presence.online_doctors === 1 ? " is" : "s are"} online now — you will be connected to the next free one.`
                    : "No doctor is online right now. You can queue for the next available doctor, or use the AI assistant below."
                }
                action={starting === "doctor" ? "Connecting…" : "Start doctor chat"}
                onClick={startDoctorChat}
                disabled={starting === "doctor"}
              />
              <ChannelCard
                icon={faRobot}
                tone="violet"
                title="AI health assistant"
                desc="Instant general health guidance — counselling only, no prescriptions. A doctor reviews AI consultations."
                action={starting === "ai" ? "Opening…" : "Ask the AI assistant"}
                onClick={startAiChat}
                disabled={starting === "ai"}
              />
            </div>

            <h2 className="mb-3 mt-10 text-sm font-bold uppercase tracking-wider text-muted-foreground">My consultations</h2>
            {mySessions.length === 0 ? (
              <p className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
                No consultations yet. Start with a channel above — your history will appear here.
              </p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {mySessions.map((s) => (
                  <li key={s.id}>
                    <button
                      onClick={() => router.push(`/consult/chat?session=${s.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-accent"
                    >
                      <Avatar className="h-10 w-10 border">
                        <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                          {s.channel === "ai" ? <FontAwesomeIcon icon={faRobot} className="h-4 w-4" /> : <FontAwesomeIcon icon={faStethoscope} className="h-4 w-4" />}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 truncate text-sm font-semibold">
                          {s.channel === "ai" ? "AI health assistant" : s.doctor_name || "Doctor chat"}
                          <SessionBadge s={s} />
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {s.last_message ? `${s.last_message.slice(0, 90)}${s.last_message.length > 90 ? "…" : ""}` : "No messages yet"} · {timeAgo(s.last_at || s.created_at)}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            {/* Doctor / admin: live chat console */}
            {user.role === "doctor" && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
                <div className="flex items-center gap-3">
                  <FontAwesomeIcon icon={faHeadset} className="h-5 w-5 text-primary" />
                  <div>
                    <p className="text-sm font-semibold">{accepting ? "You are online — new chats are routed to you" : "You are away"}</p>
                    <p className="text-xs text-muted-foreground">Keep this page open while you are available for telemedicine.</p>
                  </div>
                </div>
                <Button variant={accepting ? "outline" : "default"} size="sm" onClick={() => setAccepting((v) => !v)}>
                  {accepting ? "Switch to away" : "Go online"}
                </Button>
              </div>
            )}

            <ConsoleList
              title={`Waiting queue (${waiting.length})`}
              empty="No patients waiting."
              sessions={waiting}
              onAccept={user.role === "doctor" ? acceptChat : undefined}
            />
            <ConsoleList title={`Active chats (${active.length})`} empty="No active chats." sessions={active} />
            <ConsoleList title={`AI consultations awaiting review (${aiPending.length})`} empty="No AI consultations pending review." sessions={aiPending} />
          </>
        )}
      </main>
    </div>
  );
}

function SessionBadge({ s }: { s: ChatSessionSummary }) {
  if (s.status === "waiting") return <Badge className="bg-amber-100 text-[10px] text-amber-900 dark:bg-amber-950 dark:text-amber-100">waiting</Badge>;
  if (s.status === "active") return <Badge className="bg-emerald-100 text-[10px] text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">active</Badge>;
  if (s.status === "abandoned") return <Badge variant="secondary" className="text-[10px]">cancelled</Badge>;
  return <Badge variant="secondary" className="text-[10px]">ended</Badge>;
}

function ConsoleList({
  title,
  empty,
  sessions,
  onAccept,
}: {
  title: string;
  empty: string;
  sessions: ChatSessionSummary[];
  onAccept?: (id: number) => void;
}) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">{title}</h2>
      {sessions.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl border bg-card p-4">
              <Avatar className="h-10 w-10 border">
                <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                  {s.channel === "ai" ? <FontAwesomeIcon icon={faRobot} className="h-4 w-4" /> : initials(s.patient_name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-sm font-semibold">
                  {s.patient_name}
                  {s.channel === "ai" && <Badge variant="outline" className="text-[10px]">AI</Badge>}
                  {s.status === "waiting" && <SessionBadge s={s} />}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {s.last_message ? `${s.last_message.slice(0, 80)}${s.last_message.length > 80 ? "…" : ""}` : "No messages yet"}
                </p>
              </div>
              {onAccept && s.status === "waiting" ? (
                <Button size="sm" onClick={() => onAccept(s.id)}>
                  <FontAwesomeIcon icon={faUserClock} className="mr-1.5 h-3.5 w-3.5" /> Accept
                </Button>
              ) : (
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/consult/chat?session=${s.id}`}>Open</Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ChannelCard({
  icon,
  title,
  desc,
  action,
  onClick,
  tone,
  disabled,
}: {
  icon: IconDefinition;
  title: string;
  desc: string;
  action: string;
  onClick: () => void;
  tone: "sky" | "teal" | "violet";
  disabled?: boolean;
}) {
  const tones = {
    sky: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-200",
    teal: "bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-200",
    violet: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-200",
  };
  return (
    <div className="flex flex-col rounded-2xl border bg-card p-5 shadow-sm">
      <div className={cn("mb-4 flex h-11 w-11 items-center justify-center rounded-xl", tones[tone])}>
        <FontAwesomeIcon icon={icon} className="h-5 w-5" />
      </div>
      <h3 className="mb-1.5 text-base font-bold">{title}</h3>
      <p className="mb-4 flex-1 text-sm leading-relaxed text-muted-foreground">{desc}</p>
      <Button onClick={onClick} disabled={disabled}>
        {action}
      </Button>
    </div>
  );
}
