"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, ClipboardCheck, Printer, Stethoscope, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { api, formatTime } from "@/lib/api";
import type { Role } from "@/lib/roles";
import { OPEN_STATUSES, PRIORITY_LABEL, STATUS_LABEL, TYPE_LABEL, type ExpectedAppointment, type Visit } from "@/lib/visits-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import { CheckInSheet } from "./check-in-sheet";
import { TriageSheet } from "./triage-sheet";
import { NursingSheet } from "./nursing-notes";
import { QueueTicketDialog, type TicketVisit } from "./queue-ticket";
import { InvoiceSheet, type InvoiceTarget } from "@/components/billing/invoice-sheet";

export const PRIORITY_CLS = {
  routine: "bg-muted text-muted-foreground",
  urgent: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  emergency: "bg-destructive/15 text-destructive",
} as const;

export function StatusPill({ status }: { status: Visit["status"] }) {
  const tone = status === "completed" ? "bg-emerald-600/10 text-emerald-700 dark:text-emerald-300" : status === "cancelled" ? "bg-muted text-muted-foreground line-through" : "bg-primary/10 text-primary";
  return <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", tone)}>{STATUS_LABEL[status]}</span>;
}

/** Today's clinic queue. Records check patients in, nurses triage, doctors see who is waiting. */
export function QueuePanel({ role }: { role: Role }) {
  const canCheckIn = role === "records" || role === "nurse" || role === "admin";
  const canTriage = role === "nurse" || role === "admin";
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [expected, setExpected] = useState<ExpectedAppointment[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [checkIn, setCheckIn] = useState(false);
  const [triage, setTriage] = useState<Visit | null>(null);
  const [notesFor, setNotesFor] = useState<Visit | null>(null);
  const [billing, setBilling] = useState<InvoiceTarget>(null);
  const [ticketOf, setTicketOf] = useState<TicketVisit | null>(null);
  const canBill = role === "records" || role === "admin";

  const load = useCallback(() => {
    api<{ visits: Visit[] }>("/api/visits").then((r) => r.ok && setVisits(r.data.visits));
    if (canCheckIn) api<{ appointments: ExpectedAppointment[] }>("/api/visits/expected").then((r) => r.ok && setExpected(r.data.appointments));
  }, [canCheckIn]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function checkInAppointment(a: ExpectedAppointment) {
    const r = await api<{ queue_no: number }>("/api/visits", { method: "POST", body: { patient_id: a.patient_id, appointment_id: a.appointment_id } });
    if (!r.ok) return toast.error(r.error);
    toast.success(`${a.patient_name} checked in — queue number ${r.data.queue_no}`);
    load();
  }

  async function cancel(v: Visit) {
    if (!window.confirm(`Cancel the check-in for ${v.patient_name}?`)) return;
    const r = await api(`/api/visits/${v.id}`, { method: "PATCH", body: { action: "cancel" } });
    if (!r.ok) return toast.error(r.error);
    toast.success("Check-in cancelled");
    load();
  }

  const shown = (visits ?? []).filter((v) => showAll || OPEN_STATUSES.includes(v.status));
  const waitingCount = (visits ?? []).filter((v) => ["registered", "triage", "waiting_doctor"].includes(v.status)).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          Today’s queue · <span className="font-semibold text-foreground">{waitingCount}</span> waiting · refreshes automatically
        </p>
        <div className="ml-auto flex items-center gap-2">
          <Button variant={showAll ? "secondary" : "outline"} size="sm" onClick={() => setShowAll(!showAll)}>{showAll ? "Showing all today" : "Open visits only"}</Button>
          {canCheckIn && <Button onClick={() => setCheckIn(true)}><UserCheck className="mr-1.5 h-4 w-4" /> Check in patient</Button>}
        </div>
      </div>

      {canCheckIn && expected.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><CalendarClock className="h-4 w-4 text-primary" /> Expected today (booked appointments)</h3>
          <ul className="divide-y">
            {expected.map((a) => (
              <li key={a.appointment_id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="w-16 text-sm font-semibold tabular-nums">{formatTime(a.time)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{a.patient_name} <span className="text-xs font-normal text-muted-foreground">{a.patient_no}</span></span>
                  <span className="block truncate text-xs text-muted-foreground">{a.doctor_name}{a.reason ? ` · ${a.reason}` : ""}</span>
                </span>
                <Button size="sm" variant="outline" onClick={() => checkInAppointment(a)}>Check in</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {visits === null ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : shown.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Nobody in the queue" desc={canCheckIn ? "Check in a patient to start today’s queue." : "Patients appear here after check-in and triage."} />
      ) : (
        <ul className="space-y-3">
          {shown.map((v) => {
            const closed = v.status === "completed" || v.status === "cancelled";
            return (
              <li key={v.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4", v.priority === "emergency" && !closed && "border-destructive/50", closed && "opacity-60")}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-bold text-primary">{v.queue_no ?? "–"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{v.patient_name} <span className="text-xs font-normal text-muted-foreground">{v.patient_no}</span></p>
                  <p className="truncate text-xs text-muted-foreground">
                    {TYPE_LABEL[v.type]} · arrived {formatTime(v.arrived)}{v.doctor_name ? ` · ${v.doctor_name}` : ""}
                  </p>
                  {v.complaint && <p className="mt-0.5 line-clamp-1 text-sm">“{v.complaint}”</p>}
                  {v.allergies && <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-destructive"><AlertTriangle className="h-3 w-3" /> Allergies: {v.allergies}</p>}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline" className={cn("border-0 text-[11px]", PRIORITY_CLS[v.priority])}>{PRIORITY_LABEL[v.priority]}</Badge>
                    <StatusPill status={v.status} />
                  </div>
                  {canBill && v.status !== "cancelled" && <Button size="sm" variant="outline" onClick={() => setBilling({ visitId: v.id, patientName: v.patient_name })}>Bill</Button>}
                  {canCheckIn && <Button size="sm" variant="ghost" onClick={() => setTicketOf(v)} aria-label={`Print ticket for ${v.patient_name}`}><Printer className="mr-1 h-3.5 w-3.5" /> Ticket</Button>}
                  {!closed && (
                    <div className="flex items-center gap-1.5">
                      {canTriage && <Button size="sm" variant="ghost" onClick={() => setNotesFor(v)}>Notes</Button>}
                      {canTriage && ["registered", "triage", "waiting_doctor"].includes(v.status) && (
                        <Button size="sm" variant={v.triaged ? "outline" : "default"} onClick={() => setTriage(v)}><Stethoscope className="mr-1 h-3.5 w-3.5" />{v.triaged ? "Vitals" : "Triage"}</Button>
                      )}
                      {canCheckIn && v.status !== "in_consultation" && (
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Cancel ${v.patient_name}`} onClick={() => cancel(v)}><X className="h-4 w-4" /></Button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <CheckInSheet open={checkIn} onOpenChange={setCheckIn} onDone={load} onTicket={setTicketOf} />
      <InvoiceSheet target={billing} isAdmin={role === "admin"} onOpenChange={(o) => !o && setBilling(null)} />
      <NursingSheet visit={notesFor} canAdd onOpenChange={(o) => !o && setNotesFor(null)} />
      <TriageSheet visit={triage} onOpenChange={(o) => !o && setTriage(null)} onDone={load} />
      <QueueTicketDialog visit={ticketOf} open={!!ticketOf} onOpenChange={(o) => !o && setTicketOf(null)} />
    </div>
  );
}
