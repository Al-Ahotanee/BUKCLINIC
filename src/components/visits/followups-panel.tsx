"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Phone } from "lucide-react";
import { api, formatDatePlain } from "@/lib/api";
import type { FollowUp } from "@/lib/nursing-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/dashboard/stat-card";

/** Patients the doctor asked to return, with overdue ones first-class so staff can call them. */
export function FollowUpsPanel() {
  const [days, setDays] = useState(14);
  const [rows, setRows] = useState<FollowUp[] | null>(null);
  useEffect(() => {
    let live = true;
    api<{ followups: FollowUp[] }>(`/api/followups?days=${days}`).then((r) => live && r.ok && setRows(r.data.followups));
    return () => { live = false; };
  }, [days]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[7, 14, 30].map((d) => <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => { setRows(null); setDays(d); }}>Next {d} days</Button>)}
        <span className="ml-auto text-xs text-muted-foreground">Overdue follow-ups from the last 30 days are included.</span>
      </div>
      {rows === null ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarClock} title="No follow-ups due" desc="Patients appear here when a doctor sets a follow-up date and they have not come back yet." />
      ) : (
        <ul className="space-y-2">
          {rows.map((f) => (
            <li key={f.visit_id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{f.patient_name} <span className="text-xs font-normal text-muted-foreground">{f.patient_no}</span></p>
                <p className="text-xs text-muted-foreground">{f.diagnosis ?? "No diagnosis recorded"}{f.doctor_name ? ` · ${f.doctor_name}` : ""}</p>
              </div>
              {f.phone && <a href={`tel:${f.phone}`} className="inline-flex items-center gap-1 text-xs text-primary"><Phone className="h-3.5 w-3.5" />{f.phone}</a>}
              <span className="text-xs">{formatDatePlain(f.follow_up_date)}</span>
              {f.days_from_today < 0 ? <Badge variant="destructive">{-f.days_from_today} d overdue</Badge> : f.days_from_today === 0 ? <Badge className="bg-amber-500 text-white hover:bg-amber-500">Today</Badge> : <Badge variant="secondary">in {f.days_from_today} d</Badge>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
