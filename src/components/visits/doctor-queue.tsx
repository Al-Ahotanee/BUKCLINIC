"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ClipboardCheck, Stethoscope } from "lucide-react";
import { api, formatTime } from "@/lib/api";
import { PRIORITY_LABEL, TYPE_LABEL, type Visit } from "@/lib/visits-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import { StatusPill, PRIORITY_CLS } from "./queue-panel";
import { VisitConsultation } from "@/components/consultation/visit-consultation";

/** Doctor's list of today's patients: mine and unassigned, with a consultation screen per visit. */
export function DoctorQueue({ doctorId }: { doctorId: number }) {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [active, setActive] = useState<Visit | null>(null);

  const load = useCallback(() => {
    api<{ visits: Visit[] }>("/api/visits?open=1").then((r) => r.ok && setVisits(r.data.visits));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const mine = (visits ?? []).filter((v) => v.doctor_id === doctorId || v.doctor_id === null);
  const canSee = (v: Visit) => ["waiting_doctor", "in_consultation", "triage", "registered"].includes(v.status);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Today’s patients assigned to you or waiting for any doctor. Patients sent from triage appear first within each priority.</p>
      {visits === null ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : mine.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No patients waiting" desc="New check-ins and triaged patients show up here automatically." />
      ) : (
        <ul className="space-y-3">
          {mine.map((v) => (
            <li key={v.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4", v.priority === "emergency" && "border-destructive/50")}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">{v.queue_no ?? "–"}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{v.patient_name} <span className="text-xs font-normal text-muted-foreground">{v.patient_no}</span></p>
                <p className="truncate text-xs text-muted-foreground">{TYPE_LABEL[v.type]} · arrived {formatTime(v.arrived)}{v.triaged ? " · vitals taken" : " · not triaged yet"}</p>
                {v.complaint && <p className="line-clamp-1 text-sm">“{v.complaint}”</p>}
                {v.allergies && <p className="flex items-center gap-1 text-xs font-medium text-destructive"><AlertTriangle className="h-3 w-3" /> Allergies: {v.allergies}</p>}
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className={cn("border-0 text-[11px]", PRIORITY_CLS[v.priority])}>{PRIORITY_LABEL[v.priority]}</Badge>
                  <StatusPill status={v.status} />
                </div>
                {canSee(v) ? (
                  <Button size="sm" onClick={() => setActive(v)}><Stethoscope className="mr-1 h-3.5 w-3.5" />{v.status === "in_consultation" ? "Continue" : "Start consultation"}</Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setActive(v)}>Open</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <VisitConsultation visit={active} onOpenChange={(o) => !o && setActive(null)} onDone={load} />
    </div>
  );
}
