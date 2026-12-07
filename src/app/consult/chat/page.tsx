"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { SessionUser } from "@/lib/api";
import { api } from "@/lib/api";
import { ChatWindow } from "@/components/telemed/chat-window";

/**
 * The telemedicine chat window — a fully immersed page (own top bar, no dashboard
 * chrome). Opened as /consult/chat?session=<id>.
 */
export default function ConsultChatPage() {
  return (
    <Suspense
      fallback={<div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Loading conversation…</div>}
    >
      <ConsultChatInner />
    </Suspense>
  );
}

function ConsultChatInner() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const params = useSearchParams();
  const sessionId = Number(params.get("session") || 0);

  useEffect(() => {
    api<{ user: SessionUser }>("/api/auth/me").then((r) => {
      if (r.ok) setUser(r.data.user);
      else window.location.href = "/login";
    });
  }, []);

  if (!sessionId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 text-center text-sm text-muted-foreground">
        No consultation selected. Go back to telemedicine and start one.
      </div>
    );
  }
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <p className="text-sm font-medium">Opening your consultation…</p>
      </div>
    );
  }

  return <ChatWindow user={user} sessionId={sessionId} />;
}
