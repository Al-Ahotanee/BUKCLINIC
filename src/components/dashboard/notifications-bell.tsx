"use client";

import { useEffect, useState } from "react";
import { Bell, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NotificationItem = { kind: string; title: string; detail: string | null; at: string | null };

const when = (iso: string | null) => {
  if (!iso) return "now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const mins = Math.max(1, Math.round((Date.now() - d.getTime()) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }).format(d);
};

/** Bell in the top bar: what happened since the user's last login (lab results, prescriptions, queue). */
export function NotificationsBell() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => api<{ items: NotificationItem[] }>("/api/notifications").then((r) => live && r.ok && setItems(r.data.items));
    load();
    const t = setInterval(load, 1000 * 60);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  const count = items?.length ?? 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label={`Notifications (${count})`}>
          <Bell className="h-4.5 w-4.5" />
          {count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Notifications</span>
          <span className="text-xs font-normal text-muted-foreground">since your last login</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items === null ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        ) : count === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing new since your last login.</p>
        ) : (
          <ul className="max-h-80 overflow-y-auto py-1">
            {items.map((n, i) => (
              <li key={i} className="flex gap-3 px-3 py-2.5 text-sm odd:bg-muted/40">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden />
                <span className="min-w-0">
                  <span className="block font-medium leading-snug">{n.title}</span>
                  {n.detail && <span className="block text-xs text-muted-foreground">{n.detail}</span>}
                </span>
                <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{when(n.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
